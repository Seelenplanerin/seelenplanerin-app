import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const session = vi.hoisted(() => ({ getCommunityMe: vi.fn(), getCommunityToken: vi.fn() }));
const authenticatedFetch = vi.hoisted(() => vi.fn());
vi.mock("../lib/community-session", () => session);
vi.mock("../lib/community-auth-fetch", () => ({ authenticatedFetch }));
vi.mock("../constants/oauth", () => ({ getApiBaseUrl: () => "https://app.invalid" }));
import { communityAudioReference, prepareCommunityAudio, privateAudioReference } from "../lib/community-audio";
const start = new Date("2026-12-01T12:00:00Z").getTime();
const entry = () => ({ url: `/api/private-audio/1/playback?ticket=${"a".repeat(43)}`, expiresAt: Date.now() + 60_000 });
const playback = () => ({ url: `/api/private-audio/1?playback=${"b".repeat(43)}`, expiresAt: Date.now() + 2 * 60 * 60_000 });
const ok = (value: unknown) => ({ ok: true, json: async () => value });
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(start);
  session.getCommunityToken.mockReset().mockResolvedValue("session"); session.getCommunityMe.mockReset().mockResolvedValue({ isActive: 1 });
  authenticatedFetch.mockReset().mockImplementation(async (url: string) => ok(url.endsWith("/ticket") ? entry() : playback()));
});
afterEach(() => vi.useRealTimers());
describe("client private audio source isolation and entry/lease contract", () => {
  it("rejects private source leaks from old API responses", () => { expect(() => communityAudioReference({ isPremium: 1, audioUrl: "https://cdn.invalid/source.mp3" })).toThrow(); expect(privateAudioReference("/api/private-audio/mantra")).toContain("mantra"); });
  it("keeps public originals unchanged without requesting a ticket", async () => {
    expect(communityAudioReference({ isPremium: 0, audioUrl: "https://public.invalid/original.mp3" })).toBe("https://public.invalid/original.mp3");
    expect((await prepareCommunityAudio("https://public.invalid/original.mp3")).uri).toBe("https://public.invalid/original.mp3"); expect(authenticatedFetch).not.toHaveBeenCalled();
  });
  it("exchanges each new short-lived entry with authentication before returning only a playback URL", async () => {
    const source = await prepareCommunityAudio("/api/private-audio/1");
    expect(source.uri).toMatch(/^https:\/\/app.invalid\/api\/private-audio\/1\?playback=/); expect(source.expiresAt).toBe(start + 2 * 60 * 60_000);
    expect(authenticatedFetch.mock.calls.map(c => c[0])).toEqual(["https://app.invalid/api/private-audio/1/ticket", `https://app.invalid${entry().url}`]);
    expect(authenticatedFetch.mock.calls.every(c => c[1].method === "GET")).toBe(true);
    await prepareCommunityAudio("/api/private-audio/1"); expect(authenticatedFetch).toHaveBeenCalledTimes(4); expect(session.getCommunityMe).toHaveBeenCalledTimes(2);
  });
  it("does not request a ticket for logged-out or inactive callers", async () => {
    session.getCommunityToken.mockResolvedValue(null); await expect(prepareCommunityAudio("/api/private-audio/1")).rejects.toThrow();
    session.getCommunityToken.mockResolvedValue("session"); session.getCommunityMe.mockResolvedValue({ isActive: 0 }); await expect(prepareCommunityAudio("/api/private-audio/1")).rejects.toThrow(); expect(authenticatedFetch).not.toHaveBeenCalled();
  });
  it("rejects logout while identity is loading", async () => { session.getCommunityToken.mockResolvedValueOnce("session").mockResolvedValue(null); await expect(prepareCommunityAudio("/api/private-audio/1")).rejects.toThrow(); expect(authenticatedFetch).not.toHaveBeenCalled(); });
  it.each(["https://cdn.invalid/origin.mp3", "/api/private-audio/2/playback?ticket=" + "a".repeat(43), "/api/private-audio/1/playback?ticket=bad", "/api/private-audio/1?ticket=" + "a".repeat(43)])("rejects unexpected entry response %s", async url => {
    authenticatedFetch.mockResolvedValue(ok({ url, expiresAt: Date.now() + 60_000 })); await expect(prepareCommunityAudio("/api/private-audio/1")).rejects.toThrow(); expect(authenticatedFetch).toHaveBeenCalledTimes(1);
  });
  it.each([-1, 66_000, NaN])("rejects expired/unbounded entry lifetime %s", async ms => {
    authenticatedFetch.mockResolvedValue(ok({ ...entry(), expiresAt: Date.now() + ms })); await expect(prepareCommunityAudio("/api/private-audio/1")).rejects.toThrow();
  });
  it.each(["https://cdn.invalid/origin.mp3", "/api/private-audio/2?playback=" + "b".repeat(43), "/api/private-audio/1?playback=bad", "/api/private-audio/1?ticket=" + "a".repeat(43)])("rejects unexpected playback URL %s", async url => {
    authenticatedFetch.mockResolvedValueOnce(ok(entry())).mockResolvedValueOnce(ok({ ...playback(), url })); await expect(prepareCommunityAudio("/api/private-audio/1")).rejects.toThrow();
  });
  it.each([-1, 3 * 60 * 60_000, NaN])("rejects expired/unbounded playback lifetime %s", async ms => {
    authenticatedFetch.mockResolvedValueOnce(ok(entry())).mockResolvedValueOnce(ok({ ...playback(), expiresAt: start + ms })); await expect(prepareCommunityAudio("/api/private-audio/1")).rejects.toThrow();
  });
  it("rejects logout/member change during ticket or lease acquisition", async () => {
    for (const phase of ["ticket", "playback"]) {
      session.getCommunityToken.mockResolvedValue("session");
      authenticatedFetch.mockImplementation(async (url: string) => {
        if ((phase === "ticket") === url.endsWith("/ticket")) session.getCommunityToken.mockResolvedValue("other-member");
        return ok(url.endsWith("/ticket") ? entry() : playback());
      });
      await expect(prepareCommunityAudio("/api/private-audio/1")).rejects.toThrow();
    }
  });
  it("rechecks the original identity at 75 seconds and 15 minutes without rotating the playback source", async () => {
    const prepared = await prepareCommunityAudio("/api/private-audio/1"); const uri = prepared.uri;
    for (const ms of [75_000, 15 * 60_000]) { vi.setSystemTime(start + ms); await prepared.checkSession(); expect(prepared.uri).toBe(uri); }
    expect(authenticatedFetch).toHaveBeenCalledTimes(2);
    session.getCommunityToken.mockResolvedValue("other-member"); await expect(prepared.checkSession()).rejects.toThrow();
    session.getCommunityToken.mockResolvedValue("session"); session.getCommunityMe.mockResolvedValue({ isActive: 0 }); await expect(prepared.checkSession()).rejects.toThrow();
  });
  it("fails closed on either request failure", async () => {
    authenticatedFetch.mockResolvedValue({ ok: false }); await expect(prepareCommunityAudio("/api/private-audio/1")).rejects.toThrow();
    authenticatedFetch.mockResolvedValueOnce(ok(entry())).mockResolvedValueOnce({ ok: false }); await expect(prepareCommunityAudio("/api/private-audio/1")).rejects.toThrow();
  });
});
