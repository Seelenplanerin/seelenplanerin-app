import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { Writable, Readable, PassThrough } from "node:stream";
import { SignJWT } from "jose";
const db = vi.hoisted(() => ({ getActiveMeditations: vi.fn(), getCommunityUserByEmail: vi.fn(), getUserByOpenId: vi.fn() }));
vi.mock("../server/db", () => db);
const admin = vi.hoisted(() => ({ token: Buffer.from(JSON.stringify({ exp: new Date("2026-12-01T20:00:00Z").getTime() })).toString("base64url") + ".mock-verified" }));
vi.mock("../server/rauhnaechte-admin-auth", () => ({ verifyRauhAdminToken: (value: string) => value === admin.token }));
const openSource = vi.hoisted(() => vi.fn());
vi.mock("../server/private-audio-source", () => ({ openPrivateAudioSource: openSource }));
import { issueCommunityToken, revokeCommunityToken, COMMUNITY_SESSION_MS } from "../server/community-auth";
import { privateAudioTicketHandler, privateAudioPlaybackHandler, privateAudioStreamHandler, protectedAudioUrlFor, registerPrivateAudioRoutes, PRIVATE_AUDIO_PLAYBACK_MS, PRIVATE_AUDIO_TICKET_MS } from "../server/private-audio";
import { restSecurityGate } from "../server/security-rest-policy";
const source = "https://files.manuscdn.com/private/fixture.mp3";
const member = { id: 1, email: "fixture@example.invalid", password: `scrypt$${"a".repeat(32)}$${"b".repeat(64)}`, name: "Fixture", isActive: 1 } as any;
const start = new Date("2026-12-01T12:00:00Z").getTime();
function request(id = "1", headers: Record<string, string | undefined> = {}, query: object = {}, method = "GET") { return { params: { id }, headers, query, method } as any; }
function response() {
  const chunks: Buffer[] = [];
  const res = new Writable({ write(chunk, _encoding, callback) { chunks.push(Buffer.from(chunk)); callback(); } }) as any;
  res.statusCode = 200; res.headers = {}; res.setHeader = (key: string, value: unknown) => { res.headers[key.toLowerCase()] = value; };
  res.removeHeader = (key: string) => { delete res.headers[key.toLowerCase()]; };
  res.status = (status: number) => { res.statusCode = status; return res; };
  res.json = (value: unknown) => { res.jsonBody = value; res.end(JSON.stringify(value)); return res; };
  res.text = () => Buffer.concat(chunks).toString();
  return res;
}
async function entry(headers: Record<string, string> = { "x-community-token": token }) {
  const res = response(); await privateAudioTicketHandler(request("1", headers), res);
  expect(res.statusCode).toBe(200);
  return { ticket: new URL(res.jsonBody.url, "https://app.invalid").searchParams.get("ticket")!, ...res.jsonBody };
}
async function lease(headers: Record<string, string> = { "x-community-token": token }) {
  const ticket = await entry(headers);
  const res = response(); await privateAudioPlaybackHandler(request("1", headers, { ticket: ticket.ticket }), res);
  expect(res.statusCode).toBe(200);
  return { playback: new URL(res.jsonBody.url, "https://app.invalid").searchParams.get("playback")!, ...res.jsonBody };
}
async function media(playback: string, method = "GET", range?: string, headers: Record<string, string> = {}) {
  const res = response();
  await privateAudioStreamHandler(request("1", { ...headers, ...(range ? { range } : {}) }, { playback }, method), res);
  return res;
}
async function gatedAudio(path: string, method = "GET", headers: Record<string, string> = {}) {
  const url = new URL(path, "https://app.invalid");
  const req = Object.assign(request("1", headers, Object.fromEntries(url.searchParams), method), { path: url.pathname });
  const res = response(); const next = vi.fn();
  restSecurityGate(req, res, next);
  if (next.mock.calls.length) {
    const handler = url.pathname.endsWith("/ticket") ? privateAudioTicketHandler : url.pathname.endsWith("/playback") ? privateAudioPlaybackHandler : privateAudioStreamHandler;
    await handler(req, res);
  }
  return res;
}
let token: string;
beforeEach(() => {
  // Fake only the wall clock/timers, not the stream machinery/nextTick.
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] }); vi.setSystemTime(start);
  process.env.COMMUNITY_SESSION_SECRET = "isolated-test-secret-not-for-production-12345";
  db.getActiveMeditations.mockResolvedValue([{ id: 1, isActive: 1, isPremium: 1, audioUrl: source }, { id: 2, isActive: 1, isPremium: 0, audioUrl: source }, { id: 3, isActive: 0, isPremium: 1, audioUrl: source }]);
  db.getCommunityUserByEmail.mockResolvedValue({ ...member }); db.getUserByOpenId.mockResolvedValue(undefined);
  token = issueCommunityToken(member);
  openSource.mockImplementation(async (_source, options) => ({ status: options.range ? 206 : 200, headers: { "Content-Type": "audio/mpeg", ...(options.range ? { "Content-Range": "bytes 0-2/3" } : {}) }, ...(!options.head ? { body: Readable.from(["mp3"]) } : {}) }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); delete process.env.COMMUNITY_SESSION_SECRET; });
describe("private audio route authorization and no origin responses", () => {
  it("registers only owned fixed routes", () => {
    const app = { get: vi.fn(), head: vi.fn() }; registerPrivateAudioRoutes(app as any);
    expect(app.get.mock.calls.map(c => c[0])).toEqual(["/api/private-audio/:id/ticket", "/api/private-audio/:id/playback", "/api/private-audio/:id"]);
    expect(app.head.mock.calls.map(c => c[0])).toEqual(["/api/private-audio/:id"]);
    expect(protectedAudioUrlFor("mantra")).toBe("/api/private-audio/mantra"); expect(() => protectedAudioUrlFor(-1)).toThrow();
  });
  it.each([{}, { "x-community-token": "forged" }, { authorization: "Bearer forged" }])("denies anonymous/forged callers before media or DB resolution %j", async headers => {
    const res = response(); await privateAudioStreamHandler(request("1", headers), res); expect(res.statusCode).toBe(401); expect(openSource).not.toHaveBeenCalled(); expect(db.getActiveMeditations).not.toHaveBeenCalled(); expect(res.text()).not.toContain("https:");
  });
  it("allows active members without a paid tier and supports Range", async () => {
    const res = response(); await privateAudioStreamHandler(request("1", { "x-community-token": token, range: "bytes=0-2" }), res);
    expect(res.statusCode).toBe(206); expect(res.text()).toBe("mp3"); expect(res.headers["cache-control"]).toContain("no-store"); expect(openSource.mock.calls[0][1]).toMatchObject({ range: "bytes=0-2", head: false });
  });
  it("allows verified admin HEAD without a Community login", async () => { const res = response(); await privateAudioStreamHandler(request("1", { "x-rauh-admin-token": admin.token }, {}, "HEAD"), res); expect(res.statusCode).toBe(200); expect(res.text()).toBe(""); expect(openSource.mock.calls[0][1].head).toBe(true); });
  it("denies inactive member and expired session", async () => {
    db.getCommunityUserByEmail.mockResolvedValue({ ...member, isActive: 0 }); const res = response(); await privateAudioStreamHandler(request("1", { "x-community-token": token }), res); expect(res.statusCode).toBe(401);
    const expired = issueCommunityToken(member, Date.now() - COMMUNITY_SESSION_MS - 1); db.getCommunityUserByEmail.mockResolvedValue(member); const second = response(); await privateAudioStreamHandler(request("1", { "x-community-token": expired }), second); expect(second.statusCode).toBe(401); expect(openSource).not.toHaveBeenCalled();
  });
  it.each(["../1", "%2e%2e", "https://host.invalid/x", "0", "1/2"])("rejects traversal and URL IDs: %s", async id => { const res = response(); await privateAudioStreamHandler(request(id, { "x-community-token": token }), res); expect(res.statusCode).toBe(404); expect(openSource).not.toHaveBeenCalled(); });
  it.each(["2", "3", "404"])("does not privatize public originals or play inactive/missing rows %s", async id => { const res = response(); await privateAudioStreamHandler(request(id, { "x-community-token": token }), res); expect(res.statusCode).toBe(404); });
  it.each(["bytes=0-1,2-3", "bad", "bytes=-", "bytes=0-9999999999999999999999999"])("rejects malformed/multipart ranges %s", async range => { const res = response(); await privateAudioStreamHandler(request("1", { "x-community-token": token, range }), res); expect(res.statusCode).toBe(416); expect(openSource).not.toHaveBeenCalled(); });
  it("never serializes origin-bearing upstream errors", async () => { openSource.mockRejectedValue(new Error(source)); const res = response(); await privateAudioStreamHandler(request("1", { "x-community-token": token }), res); expect(res.statusCode).toBe(502); expect(res.text()).not.toContain(source); expect(res.text()).not.toContain("files.manuscdn"); });
});
describe("single-use entry and fixed session-bound long-running playback", () => {
  it("integrates real ticket exchange and late GET/HEAD/Range through the global REST gate without HEAD mutation", async () => {
    const headers = { "x-community-token": token };
    const ticket = await gatedAudio("/api/private-audio/1/ticket", "GET", headers);
    expect(ticket.statusCode).toBe(200);
    db.getCommunityUserByEmail.mockClear(); db.getActiveMeditations.mockClear();
    for (const path of ["/api/private-audio/1/ticket", ticket.jsonBody.url]) {
      expect((await gatedAudio(path, "HEAD", headers)).statusCode).toBe(404);
    }
    expect(db.getCommunityUserByEmail).not.toHaveBeenCalled(); expect(db.getActiveMeditations).not.toHaveBeenCalled();
    expect((await gatedAudio(ticket.jsonBody.url)).statusCode).toBe(401);
    const playback = await gatedAudio(ticket.jsonBody.url, "GET", headers);
    expect(playback.statusCode).toBe(200);
    expect((await gatedAudio(ticket.jsonBody.url, "GET", headers)).statusCode).toBe(401);
    vi.setSystemTime(start + 75_000);
    expect((await gatedAudio(playback.jsonBody.url)).statusCode).toBe(200);
    expect((await gatedAudio(playback.jsonBody.url, "HEAD")).statusCode).toBe(200);
    expect((await gatedAudio(playback.jsonBody.url, "GET", { range: "bytes=0-2" })).statusCode).toBe(206);
    expect(db.getCommunityUserByEmail).toHaveBeenCalledTimes(4);
    openSource.mockClear(); revokeCommunityToken(token);
    for (const method of ["GET", "HEAD"]) expect((await gatedAudio(playback.jsonBody.url, method)).statusCode).toBe(401);
    expect(openSource).not.toHaveBeenCalled();
  });
  it("entry expires after 60 seconds, cannot stream, and requires the original live session", async () => {
    const ticket = await entry(); expect(ticket.expiresAt).toBe(start + PRIVATE_AUDIO_TICKET_MS);
    expect(ticket.url).toMatch(/^\/api\/private-audio\/1\/playback\?ticket=[\w-]{43}$/); expect(JSON.stringify(ticket)).not.toContain("https:");
    const anonymous = response(); await privateAudioPlaybackHandler(request("1", {}, { ticket: ticket.ticket }), anonymous); expect(anonymous.statusCode).toBe(401);
    const oldMedia = response(); await privateAudioStreamHandler(request("1", {}, { ticket: ticket.ticket }), oldMedia); expect(oldMedia.statusCode).toBe(404);
    vi.setSystemTime(start + 60_000);
    const expired = response(); await privateAudioPlaybackHandler(request("1", { "x-community-token": token }, { ticket: ticket.ticket }), expired); expect(expired.statusCode).toBe(401); expect(openSource).not.toHaveBeenCalled();
  });
  it("rejects entry replay and wrong asset, while HEAD cannot consume an entry", async () => {
    const ticket = await entry();
    for (const [id, method, expected] of [["mantra", "GET", 401], ["1", "HEAD", 404], ["1", "GET", 200], ["1", "GET", 401]] as const) {
      const res = response(); await privateAudioPlaybackHandler(request(id, { "x-community-token": token }, { ticket: ticket.ticket }, method), res); expect(res.statusCode).toBe(expected);
    }
  });
  it("consumes an entry only once under concurrent exchanges", async () => {
    const ticket = await entry(); const first = response(); const second = response();
    await Promise.all([first, second].map(res => privateAudioPlaybackHandler(request("1", { "x-community-token": token }, { ticket: ticket.ticket }), res)));
    expect([first.statusCode, second.statusCode].sort()).toEqual([200, 401]);
  });
  it("does not exchange an entry across members, even when both are active", async () => {
    const ticket = await entry(); const other = { ...member, id: 2, email: "other@example.invalid" }; const otherToken = issueCommunityToken(other);
    db.getCommunityUserByEmail.mockResolvedValue(other);
    const res = response(); await privateAudioPlaybackHandler(request("1", { "x-community-token": otherToken }, { ticket: ticket.ticket }), res); expect(res.statusCode).toBe(401);
    db.getCommunityUserByEmail.mockResolvedValue(member);
    const original = response(); await privateAudioPlaybackHandler(request("1", { "x-community-token": token }, { ticket: ticket.ticket }), original); expect(original.statusCode).toBe(200);
  });
  it("accepts GET, HEAD and forward/backward/suffix seek ranges at 75 seconds and 15 minutes without extending the lease", async () => {
    const grant = await lease(); expect(grant.expiresAt).toBe(start + PRIVATE_AUDIO_PLAYBACK_MS);
    expect(grant.url).toMatch(/^\/api\/private-audio\/1\?playback=[\w-]{43}$/);
    db.getCommunityUserByEmail.mockClear();
    for (const elapsed of [75_000, 15 * 60_000]) {
      vi.setSystemTime(start + elapsed);
      for (const [method, range] of [["GET", undefined], ["HEAD", undefined], ["GET", "bytes=9000-"], ["HEAD", "bytes=10-20"], ["GET", "bytes=0-2"], ["GET", "bytes=-500"]] as const) {
        const res = await media(grant.playback, method, range);
        expect(res.statusCode).toBe(range ? 206 : 200); expect(res.headers["cache-control"]).toContain("no-store");
        expect(openSource.mock.calls.at(-1)?.[1]).toMatchObject({ head: method === "HEAD", range });
        if (method === "HEAD") expect(res.text()).toBe("");
      }
    }
    expect(db.getCommunityUserByEmail).toHaveBeenCalledTimes(12);
    vi.setSystemTime(start + PRIVATE_AUDIO_PLAYBACK_MS - 1); expect((await media(grant.playback, "HEAD")).statusCode).toBe(200);
    vi.setSystemTime(start + PRIVATE_AUDIO_PLAYBACK_MS); const calls = openSource.mock.calls.length;
    expect((await media(grant.playback, "HEAD")).statusCode).toBe(401); expect((await media(grant.playback, "GET", "bytes=0-2")).statusCode).toBe(401); expect(openSource).toHaveBeenCalledTimes(calls);
  });
  it.each(["GET", "HEAD"])("rechecks logout, status, password and member identity before every late %s", async method => {
    for (const change of ["inactive", "password", "member", "logout", "db-down"] as const) {
      vi.setSystemTime(start); db.getCommunityUserByEmail.mockResolvedValue(member); token = issueCommunityToken(member); const grant = await lease();
      vi.setSystemTime(start + 15 * 60_000);
      if (change === "inactive") db.getCommunityUserByEmail.mockResolvedValue({ ...member, isActive: 0 });
      if (change === "password") db.getCommunityUserByEmail.mockResolvedValue({ ...member, password: `scrypt$${"c".repeat(32)}$${"d".repeat(64)}` });
      if (change === "member") db.getCommunityUserByEmail.mockResolvedValue({ ...member, id: 2 });
      if (change === "logout") revokeCommunityToken(token);
      if (change === "db-down") db.getCommunityUserByEmail.mockRejectedValue(new Error("db credentials must not leak"));
      openSource.mockClear(); const res = await media(grant.playback, method, "bytes=5000-");
      expect(res.statusCode).toBe(401); expect(openSource).not.toHaveBeenCalled(); expect(res.text()).not.toContain("credentials");
    }
  });
  it("rejects another active member's explicit credentials instead of rebinding a media lease", async () => {
    const grant = await lease(); const other = { ...member, id: 2, email: "other@example.invalid" }; const otherToken = issueCommunityToken(other);
    db.getCommunityUserByEmail.mockImplementation(async email => email === member.email ? member : other);
    vi.setSystemTime(start + 75_000);
    expect((await media(grant.playback, "HEAD", undefined, { "x-community-token": otherToken })).statusCode).toBe(401);
    expect((await media(grant.playback, "GET", "bytes=1-", { "x-rauh-admin-token": admin.token })).statusCode).toBe(401);
    expect(openSource).not.toHaveBeenCalled(); expect((await media(grant.playback, "HEAD")).statusCode).toBe(200);
  });
  it("does not retain fallback admin credentials alongside a Community lease", async () => {
    const headers = { "x-community-token": token, authorization: "Bearer invalid-oauth" };
    const grant = await lease(headers); revokeCommunityToken(token); vi.setSystemTime(start + 75_000);
    expect((await media(grant.playback, "HEAD", undefined, { "x-rauh-admin-token": admin.token })).statusCode).toBe(401); expect(openSource).not.toHaveBeenCalled();
  });
  it("caps lease and stream access at the original session expiry, including requests after 15 minutes", async () => {
    token = issueCommunityToken(member, start - COMMUNITY_SESSION_MS + 16 * 60_000);
    const grant = await lease(); expect(grant.expiresAt).toBe(start + 16 * 60_000);
    vi.setSystemTime(start + 15 * 60_000); expect((await media(grant.playback, "HEAD")).statusCode).toBe(200);
    vi.setSystemTime(grant.expiresAt); expect((await media(grant.playback, "GET", "bytes=1-")).statusCode).toBe(401);
  });
  it("rechecks a cryptographically verified OAuth admin role and clamps playback to JWT expiry", async () => {
    const secret = "isolated-oauth-audio-secret-at-least-32-characters";
    vi.stubEnv("JWT_SECRET", secret); vi.stubEnv("VITE_APP_ID", "audio-fixture");
    const jwt = await new SignJWT({ openId: "fixture-admin", appId: "audio-fixture" }).setProtectedHeader({ alg: "HS256" }).setExpirationTime((start + 16 * 60_000) / 1000).sign(new TextEncoder().encode(secret));
    db.getUserByOpenId.mockResolvedValue({ role: "admin" });
    const grant = await lease({ authorization: `Bearer ${jwt}` }); expect(grant.expiresAt).toBe(start + 16 * 60_000);
    vi.setSystemTime(start + 75_000); expect((await media(grant.playback, "GET", "bytes=900-")).statusCode).toBe(206);
    vi.setSystemTime(start + 15 * 60_000); expect((await media(grant.playback, "HEAD")).statusCode).toBe(200);
    db.getUserByOpenId.mockResolvedValue({ role: "user" }); const calls = openSource.mock.calls.length;
    expect((await media(grant.playback, "HEAD")).statusCode).toBe(401); expect(openSource).toHaveBeenCalledTimes(calls);
    db.getUserByOpenId.mockResolvedValue({ role: "admin" }); vi.setSystemTime(start + 16 * 60_000);
    expect((await media(grant.playback, "GET", "bytes=0-2")).statusCode).toBe(401); expect(openSource).toHaveBeenCalledTimes(calls);
  });
  it("expires the entry if auth resolution crosses its boundary", async () => {
    const ticket = await entry(); db.getCommunityUserByEmail.mockImplementation(async () => { vi.setSystemTime(start + 61_000); return member; });
    const res = response(); await privateAudioPlaybackHandler(request("1", { "x-community-token": token }, { ticket: ticket.ticket }), res); expect(res.statusCode).toBe(401);
  });
  it("rejects mixed queries, malformed/unknown leases, asset reuse and invalid ranges without upstream access", async () => {
    const grant = await lease(); vi.setSystemTime(start + 75_000);
    for (const query of [{ playback: "bad" }, { playback: "x".repeat(43) }, { playback: [grant.playback] }, { playback: grant.playback, ticket: "x" }]) {
      const res = response(); await privateAudioStreamHandler(request("1", {}, query), res); expect([401, 404]).toContain(res.statusCode);
    }
    const wrongAsset = response(); await privateAudioStreamHandler(request("mantra", {}, { playback: grant.playback }), wrongAsset); expect(wrongAsset.statusCode).toBe(401);
    expect((await media(grant.playback, "GET", "bytes=0-1,2-3")).statusCode).toBe(416); expect(openSource).not.toHaveBeenCalled();
  });
  it("continues to check that the private asset is active on late ranges", async () => {
    const grant = await lease(); vi.setSystemTime(start + 75_000); db.getActiveMeditations.mockResolvedValue([]);
    expect((await media(grant.playback, "GET", "bytes=20-")).statusCode).toBe(404); expect(openSource).not.toHaveBeenCalled();
  });
  it("aborts an already-open response at its fixed deadline", async () => {
    const grant = await lease(); vi.setSystemTime(grant.expiresAt - 1000);
    const body = new PassThrough(); let opened = false;
    openSource.mockImplementation(async () => { opened = true; return { status: 200, headers: { "Content-Type": "audio/mpeg" }, body }; });
    const res = response(); const running = privateAudioStreamHandler(request("1", {}, { playback: grant.playback }), res);
    for (let i = 0; i < 30 && !opened; i++) await Promise.resolve(); expect(opened).toBe(true);
    await vi.advanceTimersByTimeAsync(1000); await running;
    expect(res.destroyed).toBe(true); expect(body.destroyed).toBe(true); expect(openSource.mock.calls[0][1].signal.aborted).toBe(true);
  });
});
