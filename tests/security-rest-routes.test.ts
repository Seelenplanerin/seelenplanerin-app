import { beforeAll, afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import http, { type Server } from "node:http";
const effects = vi.hoisted(() => ({
  saveWebPushSubscription: vi.fn(), sendWebPushToAll: vi.fn(), addRaunaechteWaitlist: vi.fn(),
  getWebPushSubscriptionCount: vi.fn(async () => 0), getPushRegistrationStats: vi.fn(async () => ({})),
  getActiveRaunaechteAccess: vi.fn(), bindRaunaechteJournal: vi.fn(), bindRaunaechteJournalByCode: vi.fn(), getActiveRaunaechteJournal: vi.fn(),
  daily: vi.fn(), portal: vi.fn(), cron: vi.fn(), upload: vi.fn(), presign: vi.fn(), get: vi.fn(), user: vi.fn(), verifySession: vi.fn(),
  oauth: vi.fn(), privateAudio: vi.fn(), journal: vi.fn(),
}));
vi.mock("../server/db", () => ({ ...effects, getUserByOpenId: effects.user }));
vi.mock("../server/_core/sdk", () => ({ sdk: { verifySession: effects.verifySession } }));
vi.mock("../server/_core/oauth", () => ({ registerOAuthRoutes: (app: any) => { app.get("/api/oauth/mobile", (_req: any, res: any) => { effects.oauth(); res.json({ ok: true }); }); } }));
vi.mock("../server/routers", () => ({ appRouter: {} }));
vi.mock("../server/_core/context", () => ({ createContext: vi.fn() }));
vi.mock("@trpc/server/adapters/express", () => ({ createExpressMiddleware: () => (_req: any, res: any) => res.status(404).end() }));
vi.mock("../server/seelenjournal-routes", () => ({ default: (_req: any, res: any) => { effects.journal(); res.json({ ok: true }); } }));
vi.mock("../server/private-audio", () => ({ registerPrivateAudioRoutes: (app: any) => {
  const protectedRoute = (_req: any, res: any) => { effects.privateAudio(); res.status(401).end(); };
  app.get("/api/private-audio/:id/ticket", protectedRoute);
  app.get("/api/private-audio/:id/playback", protectedRoute);
  app.head("/api/private-audio/:id", protectedRoute);
  app.get("/api/private-audio/:id", protectedRoute);
} }));
vi.mock("../server/storage", () => ({ storagePut: effects.upload, storageGetUploadUrl: effects.presign, storageGet: effects.get }));
vi.mock("../server/daily-push", () => ({ startDailyPushCron: effects.cron, sendDailyImpulsPush: effects.daily }));
vi.mock("../server/portaltage", () => ({ sendPortaltagPush: effects.portal, isPortaltag: () => false }));
vi.mock("../server/web-push", () => ({ sendWebPushToAll: effects.sendWebPushToAll }));
vi.mock("../server/journal-template", () => ({ getJournalTemplate: () => "" }));
import { createRestApp } from "../server/_core/index";
import { REST_ADMIN_ROUTES, REST_DISABLED_ROUTES, restRouteClass } from "../server/security-rest-policy";
import { issueRauhAdminToken } from "../server/rauhnaechte-admin-auth";
function request(server: Server, method: string, path: string, headers: Record<string, string> = {}, body: unknown = {}) {
  return new Promise<{ status: number; data: any; text: string; headers: http.IncomingHttpHeaders }>((resolve, reject) => {
    const raw = JSON.stringify(body);
    const req = http.request({ host: "127.0.0.1", port: (server.address() as any).port, method, path, headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(raw), ...headers } }, res => {
      let text = ""; res.on("data", c => text += c); res.on("end", () => { let data; try { data = JSON.parse(text); } catch {} resolve({ status: res.statusCode!, text, data, headers: res.headers }); });
    }); req.on("error", reject); req.end(raw);
  });
}
let server: Server;
beforeAll(async () => {
  vi.stubEnv("NODE_ENV", "production"); vi.stubEnv("SEELENPLAN_PREVIEW", "0");
  vi.stubEnv("JWT_SECRET", "isolated-test-secret-with-at-least-32-characters");
  vi.stubEnv("RAUHNAECHTE_ADMIN_PASSWORD", "isolated-admin-password");
  server = http.createServer(createRestApp().app); await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
});
afterAll(async () => { await new Promise<void>(r => server.close(() => r())); vi.unstubAllEnvs(); });
beforeEach(() => { vi.clearAllMocks(); });
describe("REST inventory is closed by default", () => {
  it.each(REST_ADMIN_ROUTES)("%s rejects unauthenticated before all effects", async route => {
    const [method, path] = route.split(" ");
    const result = await request(server, method, path, {}, { title: "x", body: "y", fileName: "a.mp3", key: "audio/a.mp3" });
    expect(result.status).toBe(401);
    for (const effect of Object.values(effects)) expect(effect).not.toHaveBeenCalled();
  });
  it.each(REST_DISABLED_ROUTES)("%s is permanently disabled for GET and POST", async path => {
    for (const method of ["GET", "POST"]) expect((await request(server, method, path, { Authorization: `Bearer ${issueRauhAdminToken()}` })).status).toBe(410);
    for (const effect of Object.values(effects)) expect(effect).not.toHaveBeenCalled();
  });
  it("rejects unknown API paths and redirects uppercase web lookalikes", async () => {
    for (const path of ["/api/new-admin-command", "/api/seelenjournal/admin/new-export", "/api/auth/unknown", "/api/get-upload-url", "/api/app/%2e%2e/%2e%2e/package.json"]) expect((await request(server, "GET", path)).status).toBe(404);
    const uppercase = await request(server, "GET", "/API/web-push/count");
    expect(uppercase.status).toBe(302);
    expect(uppercase.headers.location).toBe("/");
    expect(uppercase.headers["cache-control"]).toBe("no-store");
    expect(restRouteClass("POST", "/api/health")).toBe("unknown");
    for (const effect of Object.values(effects)) expect(effect).not.toHaveBeenCalled();
  });
  it.each(["1", "mantra"])("classifies private audio %s with GET-only ticket actions and GET/HEAD media", id => {
    const base = `/api/private-audio/${id}`;
    for (const suffix of ["", "/ticket", "/playback"]) {
      expect(restRouteClass("GET", base + suffix)).toBe("known");
      expect(restRouteClass("GET", base + suffix + "/")).toBe("known");
      expect(restRouteClass("HEAD", base + suffix)).toBe(suffix ? "unknown" : "known");
      expect(restRouteClass("HEAD", base + suffix + "/")).toBe(suffix ? "unknown" : "known");
      for (const method of ["POST", "PUT", "PATCH", "DELETE"]) expect(restRouteClass(method, base + suffix)).toBe("unknown");
    }
    for (const path of ["/api/private-audio/0/playback", "/api/private-audio/01/playback", base + "/playback/extra"]) expect(restRouteClass("GET", path)).toBe("unknown");
  });
  it.each(["1", "mantra"])("production reaches protected audio %s actions without permitting HEAD mutation or writes", async id => {
    const base = `/api/private-audio/${id}`;
    for (const suffix of ["", "/ticket", "/playback"]) expect((await request(server, "GET", base + suffix)).status).toBe(401);
    expect((await request(server, "HEAD", base)).status).toBe(401);
    expect(effects.privateAudio).toHaveBeenCalledTimes(4);
    for (const suffix of ["/ticket", "/playback"]) expect((await request(server, "HEAD", base + suffix)).status).toBe(404);
    for (const suffix of ["", "/ticket", "/playback"]) {
      for (const method of ["POST", "PUT", "PATCH", "DELETE"]) expect((await request(server, method, base + suffix)).status).toBe(404);
    }
    expect(effects.privateAudio).toHaveBeenCalledTimes(4);
    for (const [name, effect] of Object.entries(effects)) if (name !== "privateAudio") expect(effect).not.toHaveBeenCalled();
  });
  it("has only minimal public liveness", async () => {
    for (const path of ["/api/health", "/healthz"]) expect((await request(server, "GET", path)).data).toEqual({ ok: true });
    for (const effect of Object.values(effects)) expect(effect).not.toHaveBeenCalled();
  });
  it("admin entry requires server password, proves the session without DB and rejects revoked/forged/local PIN sessions", async () => {
    const path = "/api/rauhnaechte/admin/me";
    expect((await request(server, "GET", path)).status).toBe(401);
    expect((await request(server, "GET", path, { Authorization: "Bearer admin_auth=true", Cookie: "admin_auth=true" })).status).toBe(401);
    expect((await request(server, "POST", "/api/rauhnaechte/admin/login", {}, { password: "wrong-test-password" })).status).toBe(401);
    const login = await request(server, "POST", "/api/rauhnaechte/admin/login", {}, { password: "isolated-admin-password" });
    expect(login.status).toBe(200); expect(login.data.token).toBeTypeOf("string");
    const auth = { Authorization: `Bearer ${login.data.token}` };
    const proof = await request(server, "GET", path, auth);
    expect(proof.status).toBe(200); expect(proof.data).toEqual({ admin: true });
    expect(proof.headers["cache-control"]).toContain("no-store");
    expect((await request(server, "POST", "/api/rauhnaechte/admin/logout", auth)).status).toBe(200);
    expect((await request(server, "GET", path, auth)).status).toBe(401);
    for (const effect of Object.values(effects)) expect(effect).not.toHaveBeenCalled();
  });
  it("rejects reflected/untrusted credentialed CORS origins before effects", async () => {
    const result = await request(server, "POST", "/api/web-push/send", { Origin: "https://attacker.invalid", Authorization: `Bearer ${issueRauhAdminToken()}` }, { title: "x", body: "y" });
    expect(result.status).toBe(403); expect(result.headers["access-control-allow-origin"]).toBeUndefined(); expect(effects.sendWebPushToAll).not.toHaveBeenCalled();
  });
  it("allows explicitly signed admin read and revokes logout", async () => {
    const token = issueRauhAdminToken(), auth = { Authorization: `Bearer ${token}` };
    expect((await request(server, "GET", "/api/web-push/count", auth)).status).toBe(200);
    expect(effects.getWebPushSubscriptionCount).toHaveBeenCalledOnce();
    expect((await request(server, "POST", "/api/rauhnaechte/admin/logout", auth)).status).toBe(200);
    vi.clearAllMocks();
    expect((await request(server, "POST", "/api/web-push/send", auth, { title: "x", body: "y" })).status).toBe(401);
    expect(effects.sendWebPushToAll).not.toHaveBeenCalled();
  });
  it("does not trigger a portaltag push when today is not a portaltag", async () => {
    expect((await request(server, "POST", "/api/send-portaltag-push", { Authorization: `Bearer ${issueRauhAdminToken()}` })).data.sent).toBe(false);
    expect(effects.portal).not.toHaveBeenCalled();
  });
  it("keeps validated public waitlist registration without mail", async () => {
    expect((await request(server, "POST", "/api/raunaechte-waitlist", {}, { email: "test@example.invalid" })).status).toBe(200);
    expect(effects.addRaunaechteWaitlist).toHaveBeenCalledWith("test@example.invalid");
    expect((await request(server, "POST", "/api/raunaechte-waitlist", {}, { email: "<script>@example.invalid" })).status).toBe(400);
    expect(effects.addRaunaechteWaitlist).toHaveBeenCalledOnce();
  });
  it("rejects push subscriptions targeting arbitrary internal endpoints", async () => {
    expect((await request(server, "POST", "/api/web-push/subscribe", {}, { subscription: { endpoint: "https://127.0.0.1/", keys: { p256dh: "x", auth: "y" } } })).status).toBe(400);
    expect(effects.saveWebPushSubscription).not.toHaveBeenCalled();
  });
  it("preview blocks REST writes before middleware auth/database, but mounts protected audio reads", async () => {
    vi.stubEnv("SEELENPLAN_PREVIEW", "1");
    const preview = http.createServer(createRestApp().app); await new Promise<void>(r => preview.listen(0, "127.0.0.1", r));
    try {
      expect((await request(preview, "POST", "/api/web-push/send", { Authorization: `Bearer ${issueRauhAdminToken()}` }, { title: "x", body: "y" })).status).toBe(403);
      expect(effects.sendWebPushToAll).not.toHaveBeenCalled(); expect(effects.user).not.toHaveBeenCalled();
      for (const id of ["1", "mantra"]) {
        const base = `/api/private-audio/${id}`;
        for (const suffix of ["", "/ticket", "/playback"]) expect((await request(preview, "GET", base + suffix)).status).toBe(401);
        expect((await request(preview, "HEAD", base)).status).toBe(401);
        for (const suffix of ["/ticket", "/playback"]) expect((await request(preview, "HEAD", base + suffix)).status).toBe(403);
        for (const suffix of ["", "/ticket", "/playback"]) {
          for (const method of ["POST", "PUT", "PATCH", "DELETE"]) expect((await request(preview, method, base + suffix)).status).toBe(403);
        }
      }
      expect(effects.privateAudio).toHaveBeenCalledTimes(8);
      for (const path of ["/api/private-audio/0/playback", "/api/private-audio/01/playback", "/api/private-audio/1/playback/extra", "/api/private-audio/1/admin"]) expect((await request(preview, "GET", path)).status).toBe(403);
      expect(effects.privateAudio).toHaveBeenCalledTimes(8);
      expect((await request(preview, "GET", "/api/oauth/mobile?code=x&state=x")).status).toBe(403);
      expect(effects.oauth).not.toHaveBeenCalled();
    } finally { await new Promise<void>(r => preview.close(() => r())); vi.stubEnv("SEELENPLAN_PREVIEW", "0"); }
  });
});
