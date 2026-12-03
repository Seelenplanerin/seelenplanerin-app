import { afterEach, describe, expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";
const transport = vi.hoisted(() => ({ lookup: vi.fn(), get: vi.fn(), fetch: vi.fn() }));
vi.mock("node:dns/promises", () => ({ lookup: transport.lookup }));
vi.mock("node:https", () => ({ default: { get: transport.get } }));
vi.mock("../server/_core/env", () => ({ ENV: { forgeApiUrl: "https://storage.example.invalid", forgeApiKey: "test-forge-key-must-never-leave-server" } }));
import { hashJournalPassword, verifyJournalPassword, issueJournalSession, verifyJournalSession, revokeJournalSession, issueAttachmentTicket, verifyAttachmentTicket } from "../server/security-rest-auth";
import { storageGetUploadUrl, storagePut } from "../server/storage";
import { approvedAttachmentUrl, fetchApprovedAttachment } from "../server/security-rest-fetch";
import { issueRauhAdminToken, verifyRauhAdminToken, revokeRauhAdminToken } from "../server/rauhnaechte-admin-auth";
import { signJournalToken, verifyJournalToken } from "../server/rauhnaechte-access";
vi.mock("../server/db", () => ({}));
vi.mock("../server/journal-template", () => ({ getJournalTemplate: () => "" }));
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.clearAllMocks(); });
describe("passwords and revocable cryptographic sessions", () => {
  it("hashes with independent salts, verifies only valid hashes, rejects old plaintext", async () => {
    const password = "test-password-long-enough", first = await hashJournalPassword(password), second = await hashJournalPassword(password);
    expect(first).not.toEqual(second); expect(first.length).toBeLessThan(255); expect(first).not.toContain(password);
    expect(await verifyJournalPassword(password, first)).toBe(true); expect(await verifyJournalPassword("wrong", first)).toBe(false);
    expect(await verifyJournalPassword(password, password)).toBe(false); expect(await verifyJournalPassword(password, "scrypt-v1$bad$bad")).toBe(false);
  });
  it("rejects short passwords before hashing or storage", async () => { await expect(hashJournalPassword("short")).rejects.toThrow(); });
  it("binds download tickets to attachment and active session; logout revokes both", () => {
    const session = issueJournalSession("client", 1), ticket = issueAttachmentTicket(session, 7);
    expect(verifyAttachmentTicket(ticket, 7)?.clientId).toBe(1); expect(verifyAttachmentTicket(ticket, 8)).toBeNull();
    expect(verifyJournalSession(`${session.slice(0, -1)}!`)).toBeNull();
    revokeJournalSession(session); expect(verifyJournalSession(session)).toBeNull(); expect(verifyAttachmentTicket(ticket, 7)).toBeNull();
  });
  it("expires journal client/admin sessions and short-lived attachment tickets", () => {
    vi.useFakeTimers();
    const session = issueJournalSession("client", 1), ticket = issueAttachmentTicket(session, 7), admin = issueJournalSession("admin");
    vi.advanceTimersByTime(5 * 60000 + 1); expect(verifyAttachmentTicket(ticket, 7)).toBeNull();
    vi.advanceTimersByTime(8 * 3600000); expect(verifyJournalSession(admin)).toBeNull(); expect(verifyJournalSession(session)).not.toBeNull();
    vi.advanceTimersByTime(24 * 3600000); expect(verifyJournalSession(session)).toBeNull();
  });
  it("rejects weak deployment secret and invalidates admin sessions on password rotation/logout", () => {
    vi.stubEnv("JWT_SECRET", "short"); vi.stubEnv("RAUHNAECHTE_ADMIN_PASSWORD", "test-password-long-enough"); expect(() => issueRauhAdminToken()).toThrow();
    vi.stubEnv("JWT_SECRET", "a-test-only-secret-with-more-than-32-characters"); const token = issueRauhAdminToken(); expect(verifyRauhAdminToken(token)).toBe(true);
    expect(verifyRauhAdminToken(token, Date.now() + 9 * 3600000)).toBe(false);
    expect(revokeRauhAdminToken(token)).toBe(true); expect(verifyRauhAdminToken(token)).toBe(false);
    const second = issueRauhAdminToken(); vi.stubEnv("RAUHNAECHTE_ADMIN_PASSWORD", "different-test-password"); expect(verifyRauhAdminToken(second)).toBe(false);
  });
  it("Rauhnächte tokens reject missing/invalid expiry, wrong scope and invalid IDs", () => {
    vi.stubEnv("JWT_SECRET", "test-only-secret-with-more-than-32-characters");
    const token = signJournalToken({ codeId: 1, year: 2026, scope: "handoff", exp: Date.now() + 60000 });
    expect(verifyJournalToken(token, "handoff")?.codeId).toBe(1); expect(verifyJournalToken(token, "journal")).toBeNull();
    for (const claims of [{ codeId: 1, exp: NaN }, { codeId: -1, exp: Date.now() + 60000 }, { codeId: 1, exp: Date.now() + 999999999 }]) {
      const invalid = signJournalToken({ ...claims, year: 2026, scope: "handoff" }); expect(verifyJournalToken(invalid, "handoff")).toBeNull();
    }
  });
});
describe("storage never delegates server credentials", () => {
  it("fake presign fails closed without any network or key response", async () => {
    vi.stubGlobal("fetch", transport.fetch);
    await expect(storageGetUploadUrl("audio/test.mp3")).rejects.toThrow("Direktupload deaktiviert"); expect(transport.fetch).not.toHaveBeenCalled();
  });
  it("server upload keeps its bearer only on the server-to-server request", async () => {
    transport.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ url: "https://files.manuscdn.com/test.mp3" }) }); vi.stubGlobal("fetch", transport.fetch);
    const result = await storagePut("audio/test.mp3", Buffer.from("audio"), "audio/mpeg");
    expect(JSON.stringify(result)).not.toContain("forge-key"); expect(result).not.toHaveProperty("headers");
    expect((transport.fetch.mock.calls[0][1] as any).headers.Authorization).toBe("Bearer test-forge-key-must-never-leave-server");
  });
  it("storage failures never reflect upstream credentials, URLs or SQL", async () => {
    transport.fetch.mockResolvedValueOnce({ ok: false, text: async () => "sensitive-upstream-test-value" }); vi.stubGlobal("fetch", transport.fetch);
    await expect(storagePut("audio/test.mp3", "audio")).rejects.toThrow("Speicherupload fehlgeschlagen");
    await expect(storagePut("../private", "audio")).rejects.toThrow("Ungültiger Speicherschlüssel");
  });
});
describe("download origin and transport are fail closed", () => {
  it.each(["http://res.cloudinary.com/file.pdf", "https://127.0.0.1/file.pdf", "https://res.cloudinary.com.attacker.invalid/file.pdf", "https://user:pass@res.cloudinary.com/file.pdf", "https://res.cloudinary.com:444/file.pdf", "https://res.cloudinary.com/file.pdf#secret"])("rejects %s", value => { expect(approvedAttachmentUrl(value)).toBeNull(); });
  it("rejects DNS rebinding/private addresses before HTTPS", async () => {
    transport.lookup.mockResolvedValueOnce([{ address: "127.0.0.1", family: 4 }]); await expect(fetchApprovedAttachment("https://res.cloudinary.com/file.pdf")).rejects.toThrow("nicht erlaubt"); expect(transport.get).not.toHaveBeenCalled();
  });
  it("pins a validated address and rejects redirects without following Location", async () => {
    transport.lookup.mockResolvedValueOnce([{ address: "93.184.216.34", family: 4 }]);
    transport.get.mockImplementation((_url, options, callback) => {
      const request: any = new EventEmitter(); request.destroy = (error: Error) => { queueMicrotask(() => { request.emit("error", error); request.emit("close"); }); };
      const response: any = new EventEmitter(); response.statusCode = 302; response.headers = { location: "https://127.0.0.1/private" }; response.resume = vi.fn();
      const cb = vi.fn(); options.lookup("res.cloudinary.com", {}, cb); expect(cb).toHaveBeenCalledWith(null, "93.184.216.34", 4);
      queueMicrotask(() => callback(response)); return request;
    });
    await expect(fetchApprovedAttachment("https://res.cloudinary.com/file.pdf")).rejects.toThrow("nicht verfügbar"); expect(transport.get).toHaveBeenCalledOnce();
  });
});
