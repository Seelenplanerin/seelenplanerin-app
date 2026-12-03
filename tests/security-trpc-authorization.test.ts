import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CommunityUser } from "../drizzle/schema";
import type { TrpcContext } from "../server/_core/context";
const mocks = vi.hoisted(() => ({
  getCommunityUserByEmail: vi.fn(), getAllCommunityUsers: vi.fn(), createCommunityUser: vi.fn(), updateCommunityUser: vi.fn(), deleteCommunityUser: vi.fn(),
  getCommunityQuestionsByEmail: vi.fn(), getAllCommunityQuestions: vi.fn(), createCommunityQuestion: vi.fn(), answerCommunityQuestion: vi.fn(), deleteCommunityQuestion: vi.fn(),
  getActiveMeditations: vi.fn(), getAllMeditations: vi.fn(), createMeditation: vi.fn(), updateMeditation: vi.fn(), deleteMeditation: vi.fn(),
  updateCommunityUserEmailConsent: vi.fn(), getCommunityUsersWithEmailConsent: vi.fn(),
  registerPushToken: vi.fn(), getPushTokenCount: vi.fn(), getPushRegistrationStats: vi.fn(), getPushMessageHistory: vi.fn(), getAllActivePushTokens: vi.fn(),
  getAcademyWaitlist: vi.fn(), addAcademyWaitlist: vi.fn(), getRaunaechteWaitlist: vi.fn(), getRaunaechteCodeStats: vi.fn(), getAllRaunaechteCodesForYear: vi.fn(),
  validateRaunaechteCode: vi.fn(), createRaunaechteCodesBatch: vi.fn(), deactivateRaunaechteCode: vi.fn(),
  sendWelcomeEmail: vi.fn(), sendPasswordResetEmail: vi.fn(), sendBroadcastEmail: vi.fn(), verifySmtpConnection: vi.fn(),
  sendAcademyWaitlistEmail: vi.fn(), sendAcademyNotificationToOwner: vi.fn(), storagePut: vi.fn(), notifyOwner: vi.fn(),
}));
vi.mock("../server/db", () => mocks);
vi.mock("../server/email", () => mocks);
vi.mock("../server/storage", () => mocks);
vi.mock("../server/_core/notification", () => mocks);
// Router contract only: stream authorization/upstream isolation belong to the private-audio tests.
vi.mock("../server/private-audio", () => ({ protectedAudioUrlFor: (id: number | "mantra") => `/api/private-audio/${id}` }));
import { appRouter } from "../server/routers";
import { hashCommunityPassword, verifyCommunityPassword, issueCommunityToken, verifyCommunityToken, COMMUNITY_LOGIN_ERROR, consumeCommunityLoginAttempt } from "../server/community-auth";
import { issueRauhAdminToken } from "../server/rauhnaechte-admin-auth";
const firstHash = hashCommunityPassword("test-only-strong-password");
const base: CommunityUser = { id: 5, email: "member@example.test", name: "Test member", password: firstHash, isActive: 1, mustChangePassword: 0, emailConsent: 0, emailConsentDate: null, createdAt: new Date("2026-01-01") };
let row: CommunityUser;
let peer = 0;
function context(token = "", role?: "admin" | "user", headers: Record<string, string> = {}): TrpcContext {
  return { req: { headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, ip: `isolated-${++peer}`, socket: {}, protocol: "https" },
    res: { setHeader: vi.fn(), clearCookie: vi.fn() },
    user: role ? { id: 1, name: "Test admin", email: "admin@example.test", role, openId: "provider-id-not-public", providerToken: "must-not-leak" } : null } as unknown as TrpcContext;
}
function call(token = "", role?: "admin" | "user", headers: Record<string, string> = {}) { return appRouter.createCaller(context(token, role, headers)); }
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("JWT_SECRET", "test-only-signing-key-abcdefghijklmnopqrstuvwxyz");
  vi.stubEnv("COMMUNITY_SESSION_SECRET", "test-only-community-key-abcdefghijklmnopqrstuvwxyz");
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("NETWORK FORBIDDEN"); }));
  row = { ...base };
  mocks.getCommunityUserByEmail.mockImplementation(async email => email.toLowerCase() === row.email ? { ...row } : undefined);
  mocks.updateCommunityUser.mockImplementation(async (_email, data) => { row = { ...row, ...data }; });
  mocks.getAllCommunityUsers.mockResolvedValue([{ ...base, providerToken: "must-not-leak" }]);
  mocks.getCommunityQuestionsByEmail.mockResolvedValue([]);
  mocks.getAllCommunityQuestions.mockResolvedValue([]);
  mocks.getActiveMeditations.mockResolvedValue([]);
  mocks.createCommunityUser.mockResolvedValue(10);
  mocks.createCommunityQuestion.mockResolvedValue(20);
  mocks.getAllActivePushTokens.mockResolvedValue([]);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
const adminRoutes: Array<[string, unknown]> = [
  ["communityUsers.list", undefined], ["communityUsers.create", { email: "new@example.test", name: "New", password: "test-only-long-password" }], ["communityUsers.delete", { email: "other@example.test" }],
  ["academy.listWaitlist", undefined], ["push.history", undefined], ["push.stats", undefined], ["push.tokenCount", undefined], ["push.sendToAll", { title: "Test", body: "Test" }],
  ["email.verifySmtp", undefined], ["email.sendWelcome", { toEmail: "new@example.test", toName: "New", tempPassword: "not-for-mail" }],
  ["email.sendPasswordReset", { toEmail: "new@example.test", toName: "New", tempPassword: "not-for-mail" }], ["email.sendBroadcast", { subject: "Test", message: "Test" }],
  ["meditations.listAll", undefined], ["meditations.create", { title: "Test", audioUrl: "https://example.test/test.mp3" }], ["meditations.update", { id: 1, title: "Test" }], ["meditations.delete", { id: 1 }],
  ["communityQA.answer", { id: 1, antwort: "Test" }], ["communityQA.delete", { id: 1 }],
  ["raunaechte.generateCodes", { count: 1, year: 2026 }], ["raunaechte.listCodes", { year: 2026 }], ["raunaechte.deactivateCode", { id: 1 }], ["raunaechte.stats", { year: 2026 }],
  ["raunaechteWaitlist.list", undefined], ["storage.uploadAudio", { fileName: "test.mp3", base64Data: "eA==" }], ["system.notifyOwner", { title: "Test", content: "Test" }],
];
async function invoke(caller: ReturnType<typeof call>, route: string, input: unknown) {
  const [group, procedure] = route.split(".");
  return (caller as any)[group][procedure](input);
}
describe("admin-only procedure audit", () => {
  it.each(adminRoutes)("denies anonymous and community member at %s before effects", async (route, input) => {
    await expect(invoke(call(), route, input)).rejects.toMatchObject({ code: expect.stringMatching(/UNAUTHORIZED|FORBIDDEN/) });
    await expect(invoke(call(issueCommunityToken(row)), route, input)).rejects.toMatchObject({ code: expect.stringMatching(/UNAUTHORIZED|FORBIDDEN/) });
    expect(mocks.createCommunityUser).not.toHaveBeenCalled();
    expect(mocks.sendPasswordResetEmail).not.toHaveBeenCalled();
    expect(mocks.storagePut).not.toHaveBeenCalled();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });
  it("also denies a regular OAuth user and forged admin headers", async () => {
    await expect(call("", "user").communityUsers.list()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(call("", undefined, { "x-rauh-admin-token": "forged" }).push.history()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
  it("keeps the existing signed admin login usable for management and system procedures", async () => {
    const admin = call(issueRauhAdminToken());
    const users = await admin.communityUsers.list();
    expect(users).toHaveLength(1);
    expect(JSON.stringify(users)).not.toMatch(/password|scrypt|providerToken|must-not-leak/);
    mocks.notifyOwner.mockResolvedValue(true);
    await expect(admin.system.notifyOwner({ title: "Test", content: "Test" })).resolves.toEqual({ success: true });
  });
  it("uses an allowlist for auth.me without provider credentials", async () => {
    expect(await call("", "admin").auth.me()).toEqual({ id: 1, name: "Test admin", email: "admin@example.test", role: "admin" });
    expect(await call().auth.me()).toBeNull();
  });
});
describe("identity isolation and private QA", () => {
  it("member QA only queries and returns her own questions and answers", async () => {
    const own = { id: 1, vonEmail: row.email.toUpperCase(), frage: "Mine", antwort: "Mine answer" };
    mocks.getCommunityQuestionsByEmail.mockResolvedValue([own, { id: 2, vonEmail: "other@example.test", frage: "PRIVATE", antwort: "PRIVATE" }, { id: 3, vonEmail: null, frage: "ORPHAN" }]);
    expect(await call(issueCommunityToken(row)).communityQA.list()).toEqual([own]);
    expect(mocks.getCommunityQuestionsByEmail).toHaveBeenCalledWith(row.email);
    expect(mocks.getAllCommunityQuestions).not.toHaveBeenCalled();
  });
  it("admin sees all QA while ask ignores spoofed email/name", async () => {
    mocks.getAllCommunityQuestions.mockResolvedValue([{ id: 2, frage: "Other" }]);
    expect(await call(issueRauhAdminToken()).communityQA.list()).toEqual([{ id: 2, frage: "Other" }]);
    await call(issueCommunityToken(row)).communityQA.ask({ frage: "Question", von: "ADMIN", vonEmail: "admin@example.test" });
    expect(mocks.createCommunityQuestion).toHaveBeenCalledWith({ frage: "Question", von: row.name, vonEmail: row.email });
  });
  it("denies unauthenticated QA and member updates/consent on another account", async () => {
    await expect(call().communityQA.list()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    const member = call(issueCommunityToken(row));
    await expect(member.communityUsers.update({ email: "other@example.test", name: "Spoof" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(member.communityUsers.updateEmailConsent({ email: "other@example.test", consent: true })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(member.communityUsers.getEmailConsent({ email: "other@example.test" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(mocks.updateCommunityUser).not.toHaveBeenCalled();
    expect(mocks.updateCommunityUserEmailConsent).not.toHaveBeenCalled();
  });
  it("derives actual write identity and prevents changing password-duty without a password", async () => {
    const member = call(issueCommunityToken(row));
    await member.communityUsers.update({ email: row.email.toUpperCase(), name: "Renamed" });
    expect(mocks.updateCommunityUser).toHaveBeenCalledWith(row.email, { name: "Renamed" });
    await expect(member.communityUsers.update({ email: row.email, mustChangePassword: 0 })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
describe("password and session safety", () => {
  it("preserves six-character admin create/reset with mandatory change, but requires 12 for self-set passwords", async () => {
    const admin = call(issueRauhAdminToken());
    await expect(admin.communityUsers.create({ email: "short@example.test", name: "New", password: "t3stpw", mustChangePassword: 0 })).resolves.toEqual({ success: true, id: 10 });
    const created = mocks.createCommunityUser.mock.calls[0][0];
    expect(created.mustChangePassword).toBe(1);
    expect(await verifyCommunityPassword("t3stpw", created.password)).toBe(true);
    const oldToken = issueCommunityToken(row);
    await admin.communityUsers.update({ email: row.email, password: "n3wpw1", mustChangePassword: 0 });
    expect(row.mustChangePassword).toBe(1);
    expect(await verifyCommunityPassword("n3wpw1", row.password)).toBe(true);
    await expect(call(oldToken).communityUsers.me()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    const member = call(issueCommunityToken(row));
    await expect(member.communityUsers.update({ email: row.email, password: "short1", mustChangePassword: 0 })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await member.communityUsers.update({ email: row.email, password: "member-long-new-password", mustChangePassword: 0 });
    expect(row.mustChangePassword).toBe(0);
    expect(mocks.sendWelcomeEmail).not.toHaveBeenCalled();
    expect(mocks.sendPasswordResetEmail).not.toHaveBeenCalled();
  });
  it("rejects plaintext, malformed/unknown hashes and wrong passwords", async () => {
    expect(await verifyCommunityPassword("legacy-secret", "legacy-secret")).toBe(false);
    expect(await verifyCommunityPassword("test-only-strong-password", firstHash)).toBe(true);
    expect(await verifyCommunityPassword("wrong", firstHash)).toBe(false);
    expect(await verifyCommunityPassword("test", "scrypt$bad$bad")).toBe(false);
    expect(await verifyCommunityPassword("test")).toBe(false);
  });
  it("login requires a real active hashed account, not a stored email or a local flag", async () => {
    const result = await call().communityUsers.login({ email: row.email, password: "test-only-strong-password" });
    expect(result.success).toBe(true);
    expect(JSON.stringify(result)).not.toContain("scrypt$");
    row.password = "legacy-secret";
    expect(await call().communityUsers.login({ email: row.email, password: "legacy-secret" })).toEqual({ success: false, error: COMMUNITY_LOGIN_ERROR });
    row = { ...base, isActive: 0 };
    expect((await call().communityUsers.login({ email: row.email, password: "test-only-strong-password" })).success).toBe(false);
  });
  it("hashes new writes, never mails passwords, and responses contain no password hash", async () => {
    const result = await call(issueRauhAdminToken()).communityUsers.create({ email: "NEW@example.test", name: "New", password: "long-test-only-password" });
    const payload = mocks.createCommunityUser.mock.calls[0][0];
    expect(payload.email).toBe("new@example.test");
    expect(await verifyCommunityPassword("long-test-only-password", payload.password)).toBe(true);
    expect(result).toEqual({ success: true, id: 10 });
    expect(mocks.sendWelcomeEmail).not.toHaveBeenCalled();
    const admin = call(issueRauhAdminToken());
    await expect(admin.email.sendPasswordReset({ toEmail: row.email, toName: row.name, tempPassword: "not-for-mail" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(admin.email.sendWelcome({ toEmail: row.email, toName: row.name, tempPassword: "not-for-mail" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(mocks.sendPasswordResetEmail).not.toHaveBeenCalled();
  });
  it("changing password invalidates all old sessions and issues only a verified replacement", async () => {
    const old = issueCommunityToken(row), another = issueCommunityToken(row);
    const result = await call(old).communityUsers.update({ email: row.email, password: "new-long-test-password", mustChangePassword: 0 });
    expect(result.token).toBeTypeOf("string");
    expect(await verifyCommunityPassword("new-long-test-password", row.password)).toBe(true);
    await expect(call(old).communityUsers.me()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(call(another).communityUsers.me()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect((await call(result.token).communityUsers.me()).email).toBe(row.email);
  });
  it("rejects deleted/inactive accounts, DB failures, expired/revoked/tampered tokens and missing signing key", async () => {
    const token = issueCommunityToken(row);
    expect(verifyCommunityToken(`${token}x`)).toBeNull();
    expect(verifyCommunityToken(issueCommunityToken(row, 100), 100 + 8 * 60 * 60_000)).toBeNull();
    row.isActive = 0;
    await expect(call(token).communityUsers.me()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    row.isActive = 1;
    mocks.getCommunityUserByEmail.mockRejectedValueOnce(new Error("sensitive query password must not leak"));
    await expect(call(token).communityUsers.me()).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", message: "Die Sitzung kann derzeit nicht sicher bestätigt werden." });
    await call(token).communityUsers.logout();
    expect(verifyCommunityToken(token)).toBeNull();
    mocks.getCommunityUserByEmail.mockResolvedValueOnce(undefined);
    await expect(call(issueCommunityToken(row)).communityUsers.me()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    vi.stubEnv("COMMUNITY_SESSION_SECRET", "short");
    expect(verifyCommunityToken(token)).toBeNull();
    expect(() => issueCommunityToken(row)).toThrow();
  });
  it("limits logins by peer and normalized account across calls", () => {
    for (let i = 0; i < 10; i++) expect(consumeCommunityLoginAttempt(`rate-peer-${i}`, "LIMIT@example.test", 123)).toBe(true);
    expect(consumeCommunityLoginAttempt("rate-new", "limit@example.test", 123)).toBe(false);
    expect(consumeCommunityLoginAttempt("rate-new", "limit@example.test", 123 + 15 * 60_000)).toBe(true);
  });
});
describe("protected audio router integration", () => {
  it("public results exclude premium and member results never expose private origins", async () => {
    mocks.getActiveMeditations.mockResolvedValue([
      { id: 1, title: "Public", isPremium: 0, isActive: 1, audioUrl: "https://public.example.test/a.mp3" },
      { id: 2, title: "Private", isPremium: 1, isActive: 1, audioUrl: "https://private.example.test/secret.mp3" },
    ]);
    const publicRows = await call().meditations.publicList();
    expect(publicRows.map(item => item.id)).toEqual([1]);
    const rows = await call(issueCommunityToken(row)).meditations.list();
    expect(rows[1].audioUrl).toBe("/api/private-audio/2");
    expect(JSON.stringify(rows)).not.toContain("private.example.test");
    expect(await call(issueCommunityToken(row)).meditations.premiumMedia()).toEqual({ mantraAudioUrl: "/api/private-audio/mantra" });
    await expect(call().meditations.list()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(call().meditations.premiumMedia()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});
