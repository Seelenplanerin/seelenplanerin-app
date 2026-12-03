import express from "express";
import http, { type Server } from "node:http";
import { beforeAll, afterAll, beforeEach, expect, it, vi } from "vitest";
const effects = vi.hoisted(() => ({ exchangeCodeForToken: vi.fn(), getUserInfo: vi.fn(), createSessionToken: vi.fn(), authenticateRequest: vi.fn(), getUserByOpenId: vi.fn(), upsertUser: vi.fn() }));
vi.mock("../server/_core/sdk", () => ({ sdk: effects }));
vi.mock("../server/db", () => effects);
import { registerOAuthRoutes } from "../server/_core/oauth";
let server: Server;
function request(method: string, path: string, body: unknown = {}, cookie?: string) {
  return new Promise<{ status: number; data: any; cookies: string[] }>((resolve, reject) => {
    const raw = JSON.stringify(body), req = http.request({ host: "127.0.0.1", port: (server.address() as any).port, method, path, headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(raw), ...(cookie ? { Cookie: cookie } : {}) } }, res => {
      let text = ""; res.on("data", c => text += c); res.on("end", () => { let data; try { data = JSON.parse(text); } catch {} resolve({ status: res.statusCode!, data, cookies: res.headers["set-cookie"] || [] }); });
    }); req.on("error", reject); req.end(raw);
  });
}
beforeAll(async () => {
  vi.stubEnv("NODE_ENV", "production"); vi.stubEnv("OAUTH_PORTAL_URL", "https://oauth.example.invalid"); vi.stubEnv("VITE_APP_ID", "test-app");
  const app = express(); app.use(express.json()); registerOAuthRoutes(app); server = http.createServer(app); await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
});
afterAll(async () => { await new Promise<void>(r => server.close(() => r())); vi.unstubAllEnvs(); });
beforeEach(() => {
  vi.clearAllMocks(); effects.exchangeCodeForToken.mockResolvedValue({ accessToken: "mock-access-token" });
  effects.getUserInfo.mockResolvedValue({ openId: "test-open-id", name: "Test", email: "test@example.invalid" });
  effects.getUserByOpenId.mockResolvedValue({ id: 1, openId: "test-open-id", name: "Test", email: "test@example.invalid", lastSignedIn: new Date() }); effects.createSessionToken.mockResolvedValue("mock-session-token");
});
it("rejects arbitrary old base64 states and missing browser bindings before any effect", async () => {
  const state = Buffer.from("https://www.app.dieseelenplanerin.de/api/oauth/callback").toString("base64");
  expect((await request("GET", `/api/oauth/callback?code=mock-code&state=${encodeURIComponent(state)}`)).status).toBe(403);
  expect((await request("POST", "/api/oauth/mobile", { code: "mock-code", state, verifier: "x".repeat(43) })).status).toBe(403);
  for (const effect of Object.values(effects)) expect(effect).not.toHaveBeenCalled();
});
it("validates native binding then exchanges exact registered redirect only once", async () => {
  const start = await request("POST", "/api/oauth/start", { platform: "native", redirectUri: "manus20260225100439://oauth/callback" }); expect(start.status).toBe(200);
  const payload = { code: "mock-code", state: start.data.state, verifier: start.data.verifier };
  expect((await request("POST", "/api/oauth/mobile", { ...payload, verifier: "z".repeat(43) })).status).toBe(403); expect(effects.exchangeCodeForToken).not.toHaveBeenCalled();
  expect((await request("POST", "/api/oauth/mobile", payload)).status).toBe(200); expect(effects.exchangeCodeForToken).toHaveBeenCalledWith("mock-code", "manus20260225100439://oauth/callback");
  expect((await request("POST", "/api/oauth/mobile", payload)).status).toBe(403); expect(effects.exchangeCodeForToken).toHaveBeenCalledOnce();
});
it("validates web cookie binding and does not accept a forged browser callback", async () => {
  const start = await request("POST", "/api/oauth/start", { platform: "web", redirectUri: "https://www.app.dieseelenplanerin.de/api/oauth/callback" }); expect(start.status).toBe(200);
  const path = `/api/oauth/callback?code=mock-code&state=${start.data.state}`;
  expect((await request("GET", path)).status).toBe(403); expect(effects.exchangeCodeForToken).not.toHaveBeenCalled();
  expect((await request("GET", path, {}, start.cookies[0].split(";")[0])).status).toBe(302); expect(effects.exchangeCodeForToken).toHaveBeenCalledOnce();
  expect((await request("GET", path, {}, start.cookies[0].split(";")[0])).status).toBe(403);
});
