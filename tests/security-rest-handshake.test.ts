import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import { beginOAuth, consumeOAuthState } from "../server/security-rest-oauth";
import { issueAudioUploadGrant, consumeAudioUploadGrant } from "../server/security-rest-upload";
import { prepareJournalPasswordMigration, applyPreparedJournalPasswordMigration } from "../scripts/security-journal-password-migration";
import { verifyJournalPassword, hashJournalPasswordForMigration } from "../server/security-rest-auth";
function response() {
  const res: any = { data: null, statusCode: 200, cookie: vi.fn(), setHeader: vi.fn(), status: vi.fn(), json: vi.fn() };
  res.status.mockImplementation((status: number) => { res.statusCode = status; return res; }); res.json.mockImplementation((data: any) => { res.data = data; return res; }); return res;
}
beforeEach(() => { vi.stubEnv("NODE_ENV", "production"); vi.stubEnv("VITE_APP_ID", "test-app"); vi.stubEnv("OAUTH_PORTAL_URL", "https://oauth.example.invalid"); });
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });
describe("OAuth state is bound and single use before any exchange", () => {
  it("web requires same initiating browser cookie, rejects guessed/replayed state", () => {
    const res = response(); beginOAuth({ body: { platform: "web", redirectUri: "https://www.app.dieseelenplanerin.de/api/oauth/callback" } } as any, res);
    expect(res.statusCode).toBe(200); expect(res.cookie).toHaveBeenCalledOnce();
    const [name, verifier, options] = res.cookie.mock.calls[0]; expect(options).toMatchObject({ httpOnly: true, sameSite: "lax", secure: true }); expect(options).not.toHaveProperty("domain");
    expect(consumeOAuthState({ headers: {} } as any, res.data.state, "web")).toBeNull();
    const req = { headers: { cookie: `${name}=${verifier}` } } as any;
    expect(consumeOAuthState(req, res.data.state, "web")).toBe("https://www.app.dieseelenplanerin.de/api/oauth/callback");
    expect(consumeOAuthState(req, res.data.state, "web")).toBeNull(); expect(res.data).not.toHaveProperty("verifier");
  });
  it("native requires separate local verifier and disallows web flow substitution", () => {
    const res = response(); beginOAuth({ body: { platform: "native", redirectUri: "manus20260225100439://oauth/callback" } } as any, res);
    expect(res.statusCode).toBe(200); expect(res.cookie).not.toHaveBeenCalled();
    expect(consumeOAuthState({ headers: {}, body: { verifier: "x".repeat(43) } } as any, res.data.state, "native")).toBeNull();
    expect(consumeOAuthState({ headers: {}, body: { verifier: res.data.verifier } } as any, res.data.state, "web")).toBeNull();
    expect(consumeOAuthState({ headers: {}, body: { verifier: res.data.verifier } } as any, res.data.state, "native")).toBe("manus20260225100439://oauth/callback");
  });
  it("rejects arbitrary redirect origins and expires pending starts", () => {
    const invalid = response(); beginOAuth({ body: { platform: "web", redirectUri: "https://attacker.invalid/api/oauth/callback" } } as any, invalid); expect(invalid.statusCode).toBe(400);
    vi.useFakeTimers(); const res = response(); beginOAuth({ body: { platform: "native", redirectUri: "manus20260225100439://oauth/callback" } } as any, res);
    vi.advanceTimersByTime(10 * 60000 + 1); expect(consumeOAuthState({ headers: {}, body: { verifier: res.data.verifier } } as any, res.data.state, "native")).toBeNull();
  });
});
describe("delegated upload tickets never delegate deployment keys", () => {
  it("issues an exact bounded server key and consumes once before multipart processing", () => {
    const grant = issueAudioUploadGrant("test.mp3", "audio/mpeg"); expect(grant.uploadUrl).toBe("https://www.app.dieseelenplanerin.de/api/upload-audio"); expect(grant.headers).not.toHaveProperty("Authorization");
    const req: any = { headers: { "x-upload-token": grant.headers["X-Upload-Token"] } }, next = vi.fn();
    consumeAudioUploadGrant(req, response(), next); expect(next).toHaveBeenCalledOnce(); expect(req.audioUploadGrant.key).toBe(grant.key);
    const second = response(); consumeAudioUploadGrant(req, second, next); expect(second.statusCode).toBe(401); expect(next).toHaveBeenCalledOnce();
  });
  it("expired or invalid filetype tickets do not grant storage access", () => {
    expect(() => issueAudioUploadGrant("test.html", "text/html")).toThrow();
    vi.useFakeTimers(); const grant = issueAudioUploadGrant("test.mp3", "audio/mpeg"); vi.advanceTimersByTime(2 * 60000 + 1);
    const next = vi.fn(), res = response(); consumeAudioUploadGrant({ headers: { "x-upload-token": grant.headers["X-Upload-Token"] } } as any, res, next); expect(res.statusCode).toBe(401); expect(next).not.toHaveBeenCalled();
  });
});
describe("offline journal migration preserves all existing passwords", () => {
  it("hashes legacy short passwords unchanged and skips existing valid hashes", async () => {
    const existing = await hashJournalPasswordForMigration("already-hashed-password"), input = [{ id: 1, password: "short" }, { id: 2, password: existing }];
    const plan = await prepareJournalPasswordMigration(input); expect(plan).toMatchObject({ total: 2, alreadyHashed: 1 }); expect(plan.rows).toHaveLength(1);
    expect(await verifyJournalPassword("short", plan.rows[0].afterHash)).toBe(true); expect(input[0].password).toBe("short"); expect(JSON.stringify(plan)).not.toContain('"short"');
  });
  it("fails closed on unknown hashes or duplicate IDs without applying anything", async () => {
    await expect(prepareJournalPasswordMigration([{ id: 1, password: "$2b$unknown" }])).rejects.toThrow();
    await expect(prepareJournalPasswordMigration([{ id: 1, password: "one" }, { id: 1, password: "two" }])).rejects.toThrow();
  });
  it("mock-only apply uses snapshot and conditional writes, aborts changed records", async () => {
    const plan = await prepareJournalPasswordMigration([{ id: 1, password: "short" }]);
    const connection = { beginTransaction: vi.fn(), execute: vi.fn().mockResolvedValueOnce([[{ id: 1, password: "changed" }], []]), commit: vi.fn(), rollback: vi.fn() };
    await expect(applyPreparedJournalPasswordMigration(connection, plan)).rejects.toThrow(); expect(connection.execute).toHaveBeenCalledOnce(); expect(connection.rollback).toHaveBeenCalledOnce(); expect(connection.commit).not.toHaveBeenCalled();
  });
});
