import express from "express";
import http, { type Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
const db = vi.hoisted(() => Object.fromEntries([
  "getJournalClientById", "getJournalClientByEmail", "getClientEntries", "getEntryById", "getEntryAttachments", "getClientMessages", "markMessagesAsRead", "createMessage", "getUnreadMessageCount", "getAllJournalClients", "getClientsWithUnreadMessages", "createJournalClient", "updateJournalClient", "deleteJournalClient", "createEntry", "updateEntry", "deleteEntry", "createAttachment", "getAttachmentById", "deleteAttachment",
].map(name => [name, vi.fn()])) as Record<string, ReturnType<typeof vi.fn>>);
const effects = vi.hoisted(() => ({ storage: vi.fn(), fetch: vi.fn(async () => Buffer.from("pdf")), emailMessage: vi.fn(), emailEntry: vi.fn() }));
vi.mock("../server/seelenjournal-db", () => db);
vi.mock("../server/storage", () => ({ storagePut: effects.storage }));
vi.mock("../server/security-rest-fetch", () => ({ fetchApprovedAttachment: effects.fetch }));
vi.mock("../server/email", () => ({ sendSeelenjournalMessageNotification: effects.emailMessage, sendSeelenjournalEntryNotification: effects.emailEntry }));
import journal from "../server/seelenjournal-routes";
import { issueJournalSession, hashJournalPassword, verifyJournalSession } from "../server/security-rest-auth";
let server: Server;
function request(method: string, path: string, token?: string, body: unknown = {}) {
  return new Promise<{ status: number; data: any; text: string }>((resolve, reject) => {
    const raw = JSON.stringify(body), req = http.request({ host: "127.0.0.1", port: (server.address() as any).port, method, path, headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(raw), ...(token ? { Authorization: `Bearer ${token}` } : {}) } }, res => {
      let text = ""; res.on("data", c => text += c); res.on("end", () => { let data; try { data = JSON.parse(text); } catch {} resolve({ status: res.statusCode!, data, text }); });
    }); req.on("error", reject); req.end(raw);
  });
}
beforeAll(async () => { const app = express(); app.use(express.json()); app.use(journal); server = http.createServer(app); await new Promise<void>(r => server.listen(0, "127.0.0.1", r)); });
afterAll(async () => { await new Promise<void>(r => server.close(() => r())); vi.unstubAllEnvs(); });
beforeEach(() => {
  vi.clearAllMocks();
  db.getJournalClientById.mockResolvedValue({ id: 1, name: "Test", email: "test@example.invalid", isActive: 1 });
  db.getEntryById.mockResolvedValue({ id: 5, clientId: 1, isPublished: 1 });
  db.getAttachmentById.mockResolvedValue({ id: 7, entryId: 5, filename: "file.pdf", type: "pdf", url: "https://res.cloudinary.com/example.pdf" });
  db.getEntryAttachments.mockResolvedValue([]); db.getClientMessages.mockResolvedValue([]);
});
const adminRoutes = [
  "GET /admin/clients", "POST /admin/clients", "PUT /admin/clients/1", "DELETE /admin/clients/1",
  "GET /admin/clients/1/entries", "POST /admin/clients/1/entries", "PUT /admin/entries/5", "DELETE /admin/entries/5",
  "POST /admin/upload", "DELETE /admin/attachments/7", "GET /admin/clients/1/messages", "POST /admin/clients/1/messages", "POST /admin/clients/1/messages/read", "POST /admin/logout",
];
const clientRoutes = ["GET /me", "GET /entries", "GET /entries/5", "GET /messages", "POST /messages", "GET /unread-count", "POST /messages/read"];
describe("Journal separates clients and admin before effects", () => {
  it.each([...adminRoutes, ...clientRoutes, "GET /download/7"])("%s rejects without token", async route => {
    const [method, path] = route.split(" "); expect((await request(method, path)).status).toBe(401);
    for (const effect of [...Object.values(db), ...Object.values(effects)]) expect(effect).not.toHaveBeenCalled();
  });
  it.each(adminRoutes)("%s cannot be accessed by client role", async route => {
    const [method, path] = route.split(" "); expect((await request(method, path, issueJournalSession("client", 1))).status).toBe(401);
    for (const effect of [...Object.values(db), ...Object.values(effects)]) expect(effect).not.toHaveBeenCalled();
  });
  it.each(clientRoutes)("%s rejects separate admin role", async route => {
    const [method, path] = route.split(" "); expect((await request(method, path, issueJournalSession("admin"))).status).toBe(401);
    for (const effect of [...Object.values(db), ...Object.values(effects)]) expect(effect).not.toHaveBeenCalled();
  });
  it("rejects foreign and unpublished entries before fetching attachments", async () => {
    const token = issueJournalSession("client", 1);
    for (const entry of [{ id: 5, clientId: 2, isPublished: 1 }, { id: 5, clientId: 1, isPublished: 0 }]) {
      db.getEntryById.mockResolvedValue(entry); expect((await request("GET", "/entries/5", token)).status).toBe(404);
    }
    expect(db.getEntryAttachments).not.toHaveBeenCalled();
  });
  it("selects only own published entries and wraps attachment URLs", async () => {
    db.getClientEntries.mockResolvedValue([{ id: 5, clientId: 1, isPublished: 1 }]);
    db.getEntryAttachments.mockResolvedValue([{ id: 7, entryId: 5, filename: "file.pdf", type: "pdf", url: "https://res.cloudinary.com/private.pdf" }]);
    const result = await request("GET", "/entries", issueJournalSession("client", 1));
    expect(result.status).toBe(200); expect(db.getClientEntries).toHaveBeenCalledWith(1, true);
    expect(result.data[0].attachments[0].url).toMatch(/^\/api\/seelenjournal\/download\/7\?ticket=/);
    expect(result.text).not.toContain("cloudinary");
  });
  it("denies foreign, unpublished and deactivated-client attachments before upstream read", async () => {
    const token = issueJournalSession("client", 1);
    for (const entry of [{ id: 5, clientId: 2, isPublished: 1 }, { id: 5, clientId: 1, isPublished: 0 }]) {
      db.getEntryById.mockResolvedValue(entry); expect((await request("GET", "/download/7", token)).status).toBe(404);
    }
    db.getEntryById.mockResolvedValue({ id: 5, clientId: 1, isPublished: 1 }); db.getJournalClientById.mockResolvedValue({ id: 1, isActive: 0 });
    expect((await request("GET", "/download/7", token)).status).toBe(404); expect(effects.fetch).not.toHaveBeenCalled();
  });
  it("owns messages, does not mutate on GET and never broadcasts to other devices", async () => {
    const token = issueJournalSession("client", 1);
    expect((await request("GET", "/messages", token)).status).toBe(200); expect(db.getClientMessages).toHaveBeenCalledWith(1); expect(db.markMessagesAsRead).not.toHaveBeenCalled();
    db.createMessage.mockResolvedValue(10);
    expect((await request("POST", "/messages", token, { clientId: 2, fromAdmin: 1, content: "test" })).status).toBe(200);
    expect(db.createMessage).toHaveBeenCalledWith({ clientId: 1, fromAdmin: 0, content: "test" });
    expect(effects.emailMessage).not.toHaveBeenCalled(); expect(effects.emailEntry).not.toHaveBeenCalled();
  });
  it("redacts every password from the admin client list", async () => {
    db.getAllJournalClients.mockResolvedValue([{ id: 1, password: "legacy-secret", passwordHash: "hash-secret", name: "Test" }]); db.getClientsWithUnreadMessages.mockResolvedValue([]);
    const result = await request("GET", "/admin/clients", issueJournalSession("admin"));
    expect(result.status).toBe(200); expect(result.text).not.toContain("secret"); expect(result.data[0]).not.toHaveProperty("password");
  });
  it("invalidates sessions at logout", async () => {
    const token = issueJournalSession("client", 1);
    expect((await request("POST", "/logout", token)).status).toBe(200); expect(verifyJournalSession(token)).toBeNull();
    vi.clearAllMocks(); expect((await request("GET", "/entries", token)).status).toBe(401); expect(db.getClientEntries).not.toHaveBeenCalled();
  });
  it("uses hash-only login and rejects legacy plaintext without altering it", async () => {
    const hash = await hashJournalPassword("test-only-password-123");
    db.getJournalClientByEmail.mockResolvedValue({ id: 1, isActive: 1, password: hash, email: "test@example.invalid", name: "Test" });
    const result = await request("POST", "/login", undefined, { email: "test@example.invalid", password: "test-only-password-123" });
    expect(result.status).toBe(200); expect(verifyJournalSession(result.data.token)?.clientId).toBe(1); expect(result.text).not.toContain("scrypt");
    db.getJournalClientByEmail.mockResolvedValue({ id: 1, isActive: 1, password: "test-only-password-123" });
    expect((await request("POST", "/login", undefined, { email: "test@example.invalid", password: "test-only-password-123" })).status).toBe(401);
    expect(db.updateJournalClient).not.toHaveBeenCalled();
  });
  it("never enables a built-in/default journal admin password", async () => {
    vi.stubEnv("SEELENJOURNAL_ADMIN_EMAIL", ""); vi.stubEnv("SEELENJOURNAL_ADMIN_PASSWORD_HASH", "");
    expect((await request("POST", "/admin/login", undefined, { email: "admin@example.invalid", password: "not-a-real-password" })).status).toBe(503);
  });
});
