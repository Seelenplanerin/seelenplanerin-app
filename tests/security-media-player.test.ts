import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Small deterministic hook harness: no DOM/native runtime, media, DB, storage or network.
// State/ref slots survive rerenders; effects run once and clean up on unmount.
const hooks = vi.hoisted(() => ({ slots: [] as any[], cursor: 0, cleanup: null as null | (() => void), mounted: false }));
const env = vi.hoisted(() => ({ me: vi.fn(), token: vi.fn(), fetch: vi.fn(), sessionListener: null as null | (() => void), appListener: null as null | ((state: string) => void) }));
vi.mock("react", () => ({
  useRef: (initial: unknown) => { const i = hooks.cursor++; return hooks.slots[i] ??= { current: initial }; },
  useState: (initial: unknown) => { const i = hooks.cursor++; if (!(i in hooks.slots)) hooks.slots[i] = initial; return [hooks.slots[i], (value: unknown) => { hooks.slots[i] = value; }]; },
  useCallback: (callback: unknown) => callback,
  useEffect: (effect: () => (() => void)) => { if (!hooks.mounted) { hooks.mounted = true; hooks.cleanup = effect(); } },
}));
vi.mock("react-native", () => ({ Platform: { OS: "web" }, AppState: { addEventListener: (_event: string, callback: (state: string) => void) => { env.appListener = callback; return { remove: vi.fn() }; } } }));
vi.mock("../lib/community-session", () => ({ getCommunityMe: env.me, getCommunityToken: env.token, subscribeCommunitySession: (callback: () => void) => { env.sessionListener = callback; return () => { env.sessionListener = null; }; } }));
vi.mock("../lib/community-auth-fetch", () => ({ authenticatedFetch: env.fetch }));
vi.mock("../constants/oauth", () => ({ getApiBaseUrl: () => "https://app.invalid" }));
import { useCommunityAudio } from "../lib/use-community-audio";
const start = new Date("2026-12-01T12:00:00Z").getTime();
const maxMs = 2 * 60 * 60_000;
let players: FakeAudio[];
class FakeAudio {
  src = ""; preload = ""; currentTime = 0; duration = 3600; paused = true;
  onloadedmetadata: null | (() => void) = null; onended: null | (() => void) = null; onerror: null | (() => void) = null;
  play = vi.fn(async () => { this.paused = false; });
  pause = vi.fn(() => { this.paused = true; });
  removeAttribute = vi.fn((name: string) => { if (name === "src") this.src = ""; });
  load = vi.fn();
  constructor() { players.push(this); }
}
function render() { hooks.cursor = 0; return useCommunityAudio(); }
function deferred<T>() { let resolve!: (value: T) => void; let reject!: (reason?: unknown) => void; const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(start); hooks.slots = []; hooks.cleanup = null; hooks.mounted = false;
  players = []; vi.stubGlobal("Audio", FakeAudio);
  env.me.mockReset().mockResolvedValue({ isActive: 1 }); env.token.mockReset().mockResolvedValue("session");
  env.fetch.mockReset().mockImplementation(async (url: string) => ({ ok: true, json: async () => url.endsWith("/ticket")
    ? { url: `/api/private-audio/1/playback?ticket=${"a".repeat(43)}`, expiresAt: Date.now() + 60_000 }
    : { url: `/api/private-audio/1?playback=${"b".repeat(43)}`, expiresAt: Date.now() + maxMs } }));
});
afterEach(() => { hooks.cleanup?.(); vi.unstubAllGlobals(); vi.useRealTimers(); });
describe("bounded Community playback without URL rotation", () => {
  it("preserves player, position, seek and paused state at 75 seconds and 15 minutes", async () => {
    let audio = render(); await audio.play("/api/private-audio/1"); const player = players[0]; const uri = player.src;
    player.currentTime = 73;
    await vi.advanceTimersByTimeAsync(75_000); audio = render();
    expect(audio.isPlaying).toBe(true); expect(audio.currentTime).toBe(73); expect(player.src).toBe(uri); expect(players).toHaveLength(1);
    await audio.seek(1800); expect(player.currentTime).toBe(1800);
    await audio.play("/api/private-audio/1"); expect(player.paused).toBe(true); expect(render().isPlaying).toBe(false);
    await vi.advanceTimersByTimeAsync(15 * 60_000 - 75_000);
    expect(player.currentTime).toBe(1800); expect(player.paused).toBe(true); expect(player.src).toBe(uri); expect(render().isPlaying).toBe(false);
    await render().seek(120); expect(player.currentTime).toBe(120); expect(player.paused).toBe(true);
    await render().play("/api/private-audio/1"); expect(render().isPlaying).toBe(true); expect(player.paused).toBe(false); expect(player.currentTime).toBe(120);
    expect(players).toHaveLength(1); expect(env.fetch).toHaveBeenCalledTimes(2); expect(player.src).toBe(uri);
  });
  it.each([true, false])("stops buffered playback exactly at the fixed deadline (paused=%s)", async paused => {
    await render().play("/api/private-audio/1"); const player = players[0]; player.currentTime = 250;
    if (paused) await render().play("/api/private-audio/1");
    // Advancing fake timers (not only Date) exercises the actual deadline callback.
    await vi.advanceTimersByTimeAsync(maxMs - 1); expect(player.src).not.toBe("");
    await vi.advanceTimersByTimeAsync(1);
    expect(player.paused).toBe(true); expect(player.src).toBe(""); expect(render().currentUrl).toBeNull(); expect(render().isPlaying).toBe(false); expect(env.fetch).toHaveBeenCalledTimes(2);
  });
  it("stops at a session-clamped deadline even when the media is buffered", async () => {
    env.fetch.mockImplementation(async (url: string) => ({ ok: true, json: async () => url.endsWith("/ticket")
      ? { url: `/api/private-audio/1/playback?ticket=${"a".repeat(43)}`, expiresAt: Date.now() + 60_000 }
      : { url: `/api/private-audio/1?playback=${"b".repeat(43)}`, expiresAt: Date.now() + 16 * 60_000 } }));
    await render().play("/api/private-audio/1");
    await vi.advanceTimersByTimeAsync(15 * 60_000); expect(render().isPlaying).toBe(true);
    await vi.advanceTimersByTimeAsync(60_000); expect(render().isPlaying).toBe(false); expect(players[0].src).toBe("");
  });
  it.each(["inactive", "logout", "member", "unavailable"])("stops an existing stream on a live identity failure: %s", async reason => {
    await render().play("/api/private-audio/1"); await vi.advanceTimersByTimeAsync(75_000);
    if (reason === "inactive") env.me.mockResolvedValue({ isActive: 0 });
    if (reason === "logout") { env.token.mockResolvedValue(null); env.sessionListener?.(); }
    if (reason === "member") env.token.mockResolvedValue("other-member");
    if (reason === "unavailable") env.me.mockRejectedValue(new Error("offline"));
    await vi.advanceTimersByTimeAsync(15_000);
    expect(render().isPlaying).toBe(false); expect(players[0].paused).toBe(true); expect(players[0].src).toBe(""); expect(env.fetch).toHaveBeenCalledTimes(2);
  });
  it("validates the original session before resume/seek and never starts a new ticket on identity change", async () => {
    await render().play("/api/private-audio/1"); await render().play("/api/private-audio/1"); env.token.mockResolvedValue("other-member");
    await render().play("/api/private-audio/1"); expect(render().isPlaying).toBe(false); expect(players[0].src).toBe(""); expect(env.fetch).toHaveBeenCalledTimes(2);
  });
  it("ignores a late poll failure after a deliberately new playback has started", async () => {
    await render().play("/api/private-audio/1"); const oldCheck = deferred<{ isActive: number }>(); env.me.mockReturnValueOnce(oldCheck.promise);
    await vi.advanceTimersByTimeAsync(15_000); render().stop(); await render().play("/api/private-audio/1");
    oldCheck.reject(new Error("old request failed")); await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    expect(render().isPlaying).toBe(true); expect(players).toHaveLength(2); expect(players[1].src).not.toBe("");
  });
  it("rejects a late playback grant after logout without creating a player", async () => {
    const pending = deferred<any>(); env.fetch.mockReturnValueOnce(pending.promise); const starting = render().play("/api/private-audio/1");
    for (let i = 0; i < 12; i++) await Promise.resolve(); env.token.mockResolvedValue(null); env.sessionListener?.();
    pending.resolve({ ok: true, json: async () => ({ url: `/api/private-audio/1/playback?ticket=${"a".repeat(43)}`, expiresAt: start + 60_000 }) });
    await starting; expect(players).toHaveLength(0); expect(render().isPlaying).toBe(false);
  });
  it("stops on background and unmount and ignores old media errors", async () => {
    await render().play("/api/private-audio/1"); const oldError = players[0].onerror;
    env.appListener?.("background"); expect(players[0].src).toBe("");
    await render().play("/api/private-audio/1"); oldError?.(); expect(render().isPlaying).toBe(true);
    hooks.cleanup?.(); hooks.cleanup = null; expect(players[1].src).toBe(""); expect(vi.getTimerCount()).toBe(0);
  });
  it("does not seek outside finite media bounds", async () => {
    await render().play("/api/private-audio/1"); players[0].currentTime = 100;
    for (const seconds of [-1, NaN, Infinity, 3601]) await render().seek(seconds);
    expect(players[0].currentTime).toBe(100); expect(env.fetch).toHaveBeenCalledTimes(2);
  });
});
