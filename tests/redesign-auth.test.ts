import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import type { CommunityUser } from "../drizzle/schema";
import type { TrpcContext } from "../server/_core/context";

const mocks = vi.hoisted(() => ({
  getCommunityUserByEmail: vi.fn(), getAllCommunityUsers: vi.fn(), createCommunityUser: vi.fn(),
  updateCommunityUser: vi.fn(), deleteCommunityUser: vi.fn(), updateCommunityUserEmailConsent: vi.fn(),
  getActiveMeditations: vi.fn(), getAllMeditations: vi.fn(), createMeditation: vi.fn(), updateMeditation: vi.fn(), deleteMeditation: vi.fn(),
  getAllCommunityQuestions: vi.fn(), getCommunityQuestionsByEmail: vi.fn(), createCommunityQuestion: vi.fn(), answerCommunityQuestion: vi.fn(), deleteCommunityQuestion: vi.fn(),
  registerPushToken: vi.fn(), getPushTokenCount: vi.fn(), getPushRegistrationStats: vi.fn(), getPushMessageHistory: vi.fn(),
  getAcademyWaitlist: vi.fn(), getCommunityUsersWithEmailConsent: vi.fn(),
  sendWelcomeEmail: vi.fn(), sendPasswordResetEmail: vi.fn(), sendBroadcastEmail: vi.fn(), verifySmtpConnection: vi.fn(),
  sendAcademyWaitlistEmail: vi.fn(), sendAcademyNotificationToOwner: vi.fn(), storagePut: vi.fn(), notifyOwner: vi.fn(),
}));
vi.mock("../server/db", () => mocks);
vi.mock("../server/email", () => mocks);
vi.mock("../server/storage", () => mocks);
vi.mock("../server/_core/notification", () => mocks);
vi.mock("../server/private-audio", () => ({ protectedAudioUrlFor: (id: number | "mantra") => `/api/private-audio/${id}` }));
const clientMocks = vi.hoisted(() => ({ community: vi.fn(), admin: vi.fn(), oauth: vi.fn() }));
vi.mock("../constants/oauth", () => ({ getApiBaseUrl: () => "https://preview.example.test" }));
vi.mock("../lib/community-session", () => ({ getCommunityToken: clientMocks.community }));
vi.mock("../lib/raunaechte-admin-api", () => ({ getRauhAdminToken: clientMocks.admin }));
vi.mock("../lib/_core/auth", () => ({ getSessionToken: clientMocks.oauth }));
import { authenticatedFetch, communityAuthHeaders, isOwnedApiRequest } from "../lib/community-auth-fetch";
import { appRouter } from "../server/routers";
import { issueRauhAdminToken } from "../server/rauhnaechte-admin-auth";
import {
  COMMUNITY_LOGIN_ERROR, COMMUNITY_SESSION_MS, consumeCommunityLoginAttempt,
  issueCommunityToken, verifyCommunityToken, hashCommunityPassword, verifyCommunityPassword,
} from "../server/community-auth";

const loginPassword = "test-only-long-password";
const baseUser: CommunityUser = { id: 27, email: "member@example.com", password: hashCommunityPassword(loginPassword), name: "Mitglied", isActive: 1, mustChangePassword: 0, emailConsent: 0, emailConsentDate: null, createdAt: new Date("2026-01-01") };
let row: CommunityUser;
let requestId = 0;
function caller(token = "", oauthRole?: "user" | "admin", headers: Record<string, string> = {}) {
  const ctx = {
    req: { headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, ip: `test-peer-${++requestId}`, socket: {}, protocol: "https" },
    res: { setHeader: vi.fn(), clearCookie: vi.fn() },
    user: oauthRole ? { id: 3, openId: "oauth", email: "hallo@seelenplanerin.de", name: "OAuth", role: oauthRole } : null,
  } as unknown as TrpcContext;
  return appRouter.createCaller(ctx);
}
beforeEach(() => {
  vi.clearAllMocks();
  clientMocks.community.mockResolvedValue("community-token");
  clientMocks.admin.mockReturnValue("verified-rauh-token");
  clientMocks.oauth.mockResolvedValue(null);
  vi.stubEnv("JWT_SECRET", "test-only-community-key-with-more-than-32-chars");
  row = { ...baseUser };
  mocks.getCommunityUserByEmail.mockImplementation(async (email: string) => email === row.email ? { ...row } : undefined);
  mocks.getAllCommunityUsers.mockResolvedValue([{ ...row }]);
  mocks.getActiveMeditations.mockResolvedValue([]);
  mocks.getAllMeditations.mockResolvedValue([]);
  mocks.getAllCommunityQuestions.mockResolvedValue([]);
  mocks.getCommunityQuestionsByEmail.mockResolvedValue([]);
  mocks.updateCommunityUser.mockImplementation(async (_email: string, data: Partial<CommunityUser>) => { row = { ...row, ...data }; });
  mocks.createCommunityUser.mockResolvedValue(45);
  mocks.createCommunityQuestion.mockResolvedValue(61);
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("NETWORK FORBIDDEN IN MOCKED AUTH TESTS"); }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("Community tokens and compatible password verification", () => {
  it("rejects plaintext and supports salted scrypt hashes after explicit migration", async () => {
    expect(await verifyCommunityPassword("legacy-secret", "legacy-secret")).toBe(false);
    expect(await verifyCommunityPassword(loginPassword, row.password)).toBe(true);
    expect(await verifyCommunityPassword("wrong", row.password)).toBe(false);
    expect(await verifyCommunityPassword("missing-community-account")).toBe(false);
    const hash = hashCommunityPassword("new-secret");
    expect(hash).not.toContain("new-secret");
    expect(hash.length).toBeLessThanOrEqual(255);
    expect(await verifyCommunityPassword("new-secret", hash)).toBe(true);
    expect(await verifyCommunityPassword("wrong", hash)).toBe(false);
  });
  it("rejects tampering, expiry and cross-scope admin tokens", () => {
    const token = issueCommunityToken(row, 1000);
    expect(verifyCommunityToken(token, 1001)?.sub).toBe(row.id);
    expect(verifyCommunityToken(token, 1000 + COMMUNITY_SESSION_MS)).toBeNull();
    expect(verifyCommunityToken(`x${token}`, 1001)).toBeNull();
    expect(verifyCommunityToken(issueRauhAdminToken())).toBeNull();
  });
  it("fails closed without a strong signing secret", () => {
    vi.stubEnv("JWT_SECRET", "short"); vi.stubEnv("COMMUNITY_SESSION_SECRET", "");
    expect(() => issueCommunityToken(row)).toThrow();
    expect(verifyCommunityToken("any.token")).toBeNull();
  });
  it("rate-limits both account and peer independently", () => {
    for (let i = 0; i < 10; i++) expect(consumeCommunityLoginAttempt(`peer-${i}`, "rate-only@example.com", 123)).toBe(true);
    expect(consumeCommunityLoginAttempt("another-peer", "rate-only@example.com", 123)).toBe(false);
    expect(consumeCommunityLoginAttempt("another-peer", "rate-only@example.com", 123 + 15 * 60_000)).toBe(true);
    for (let i = 0; i < 30; i++) expect(consumeCommunityLoginAttempt("same-peer", `unique-${i}@example.com`, 123)).toBe(true);
    expect(consumeCommunityLoginAttempt("same-peer", "last@example.com", 123)).toBe(false);
  });
});

describe("server-side Community authorization", () => {
  it("login returns a bounded session and redacted profile with neutral failure messages", async () => {
    const success = await caller().communityUsers.login({ email: row.email, password: loginPassword });
    expect(success.success).toBe(true);
    if (!success.success) throw new Error("expected login");
    expect(success.token).toBeTruthy();
    expect(success.user).not.toHaveProperty("password");
    expect(await caller(success.token).communityUsers.me()).toMatchObject({ id: row.id, email: row.email });
    const wrong = await caller().communityUsers.login({ email: row.email, password: "wrong" });
    const missing = await caller().communityUsers.login({ email: "absent@example.com", password: "wrong" });
    row.isActive = 0;
    const inactive = await caller().communityUsers.login({ email: row.email, password: loginPassword });
    expect([wrong, missing, inactive]).toEqual(Array(3).fill({ success: false, error: COMMUNITY_LOGIN_ERROR }));
  });
  it("login applies rate limiting before lookup", async () => {
    for (let i = 0; i < 10; i++) await caller().communityUsers.login({ email: "limited-route@example.com", password: "wrong" });
    const lookups = mocks.getCommunityUserByEmail.mock.calls.length;
    expect(await caller().communityUsers.login({ email: "limited-route@example.com", password: "wrong" })).toEqual({ success: false, error: COMMUNITY_LOGIN_ERROR });
    expect(mocks.getCommunityUserByEmail).toHaveBeenCalledTimes(lookups);
  });
  it("re-reads active status and password fingerprint on every protected call", async () => {
    const client = caller(issueCommunityToken(row));
    await client.communityUsers.me();
    row.isActive = 0;
    await expect(client.meditations.list()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    row.isActive = 1; row.password = "changed-by-admin";
    await expect(client.communityQA.list()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(mocks.getCommunityUserByEmail).toHaveBeenCalledTimes(3);
  });
  it("revokes the current token on logout", async () => {
    const client = caller(issueCommunityToken(row));
    await client.communityUsers.logout();
    await expect(client.communityUsers.me()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
  it("does not promote OAuth user, admin email, local flags, PIN, or malformed token", async () => {
    for (const client of [caller(), caller("forged", "user", { "x-admin-pin": "1234", "x-is-admin": "true" }), caller("forged")]) {
      await expect(client.communityUsers.list()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
      await expect(client.meditations.list()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    }
  });
  it("restricts admin list/CRUD, mail, push, upload and waitlist without side effects", async () => {
    const client = caller(issueCommunityToken(row));
    const denied = [
      () => client.communityUsers.list(), () => client.communityUsers.create({ email: "new@example.com", password: "secret", name: "N" }),
      () => client.communityUsers.delete({ email: row.email }), () => client.meditations.listAll(),
      () => client.meditations.create({ title: "X", audioUrl: "https://example.com/x.mp3" }),
      () => client.meditations.delete({ id: 1 }), () => client.meditations.update({ id: 1, title: "X" }),
      () => client.communityQA.answer({ id: 1, antwort: "X" }), () => client.communityQA.delete({ id: 1 }),
      () => client.email.verifySmtp(), () => client.email.sendWelcome({ toEmail: row.email, toName: row.name, tempPassword: "X" }),
      () => client.email.sendPasswordReset({ toEmail: row.email, toName: row.name, tempPassword: "X" }),
      () => client.email.sendBroadcast({ subject: "X", message: "X" }), () => client.push.sendToAll({ title: "X", body: "X" }),
      () => client.push.stats(), () => client.push.tokenCount(), () => client.push.history(),
      () => client.academy.listWaitlist(), () => client.storage.uploadAudio({ fileName: "a.mp3", base64Data: "YQ==" }),
    ];
    for (const action of denied) await expect(action()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(mocks.createCommunityUser).not.toHaveBeenCalled(); expect(mocks.sendPasswordResetEmail).not.toHaveBeenCalled();
    expect(mocks.storagePut).not.toHaveBeenCalled(); expect(fetch).not.toHaveBeenCalled();
  });
  it("allows only verified Rauh-admin/OAuth admin and redacts passwords even for admins", async () => {
    for (const admin of [caller(issueRauhAdminToken()), caller("", "admin")]) {
      expect(await admin.communityUsers.list()).toEqual([expect.not.objectContaining({ password: row.password })]);
      await admin.meditations.listAll();
    }
    expect(mocks.getAllMeditations).toHaveBeenCalledTimes(2);
  });
  it("keeps independent Community and Admin tokens separate", async () => {
    const client = caller(issueRauhAdminToken(), undefined, { "x-community-token": issueCommunityToken(row) });
    expect(await client.communityUsers.me()).toMatchObject({ id: row.id });
    await client.communityUsers.list();
  });
  it("rejects cross-account profile/consent updates, rotates own password token", async () => {
    const token = issueCommunityToken(row), client = caller(token);
    await expect(client.communityUsers.update({ email: "other@example.com", password: "hijack-long-password" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(client.communityUsers.updateEmailConsent({ email: "other@example.com", consent: true })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(client.communityUsers.getEmailConsent({ email: "other@example.com" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await client.communityUsers.updateEmailConsent({ email: row.email, consent: true });
    expect(mocks.updateCommunityUserEmailConsent).toHaveBeenCalledWith(row.email, true);
    const updated = await client.communityUsers.update({ email: row.email, password: "new-password-long", mustChangePassword: 0 });
    expect(row.password).toMatch(/^scrypt\$/);
    await expect(client.communityUsers.me()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(await caller(updated.token).communityUsers.me()).toMatchObject({ id: row.id });
  });
  it("publicList exposes only active free HTTPS audio, while premium media requires membership", async () => {
    const records = [
      { id: 1, isActive: 1, isPremium: 0, audioUrl: "https://example.com/free.mp3" },
      { id: 2, isActive: 1, isPremium: 1, audioUrl: "https://example.com/premium.mp3" },
      { id: 3, isActive: 0, isPremium: 0, audioUrl: "https://example.com/inactive.mp3" },
      { id: 4, isActive: 1, isPremium: 0, audioUrl: "http://example.com/insecure.mp3" },
      { id: 5, isActive: 1, isPremium: 0, audioUrl: "javascript:alert(1)" },
      { id: 6, isActive: 1, isPremium: 0, audioUrl: "https://user:password@example.com/a.mp3" },
    ];
    mocks.getActiveMeditations.mockResolvedValue(records);
    expect(await caller().meditations.publicList()).toMatchObject([records[0]]);
    expect(await caller(issueCommunityToken(row)).meditations.list()).toMatchObject([records[0], { ...records[1], audioUrl: "/api/private-audio/2" }]);
    await expect(caller().meditations.premiumMedia()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(await caller(issueCommunityToken(row)).meditations.premiumMedia()).toHaveProperty("mantraAudioUrl");
  });
  it("derives QA identity on the server and excludes foreign questions and answers", async () => {
    const client = caller(issueCommunityToken(row));
    await client.communityQA.ask({ frage: "Meine Frage", von: "Admin", vonEmail: "hallo@seelenplanerin.de" });
    expect(mocks.createCommunityQuestion).toHaveBeenCalledWith({ frage: "Meine Frage", von: row.name, vonEmail: row.email });
    mocks.getAllCommunityQuestions.mockResolvedValue([{ id: 1, frage: "Own", vonEmail: row.email }, { id: 2, frage: "Other", vonEmail: "other@example.com" }]);
    mocks.getCommunityQuestionsByEmail.mockResolvedValue([{ id: 1, frage: "Own", vonEmail: row.email }, { id: 2, frage: "Other", vonEmail: "other@example.com" }]);
    const questions = await client.communityQA.list();
    expect(questions).toHaveLength(1); expect(questions[0]).toHaveProperty("vonEmail", row.email);
    expect(mocks.getCommunityQuestionsByEmail).toHaveBeenCalledWith(row.email);
    const adminQuestions = await caller(issueRauhAdminToken()).communityQA.list();
    expect(adminQuestions[1]).toHaveProperty("vonEmail", "other@example.com");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("recovery is neutral and never changes a password or sends arbitrary mail", async () => {
    const result = await caller().communityUsers.recovery();
    expect(result.message).toContain("hallo@seelenplanerin.de");
    await expect(caller().communityUsers.update({ email: row.email, password: "hijack" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(mocks.updateCommunityUser).not.toHaveBeenCalled(); expect(mocks.sendPasswordResetEmail).not.toHaveBeenCalled();
  });
  it("never accepts a claimed push-account email without a verified session", async () => {
    await expect(caller().push.registerToken({ token: "ExpoPushToken[test]", communityEmail: row.email })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await caller(issueCommunityToken(row), undefined, { "x-community-token": issueCommunityToken(row) }).push.registerToken({ token: "ExpoPushToken[test]", communityEmail: "forged@example.com" });
    expect(mocks.registerPushToken).toHaveBeenCalledWith(expect.objectContaining({ communityEmail: row.email }));
  });
});

describe("Client preview source regressions (no native runtime/network)", () => {
  const source = (path: string) => readFileSync(new NodeURL(`../${path}`, import.meta.url), "utf8");
  it("attaches independent tokens without overwriting existing OAuth, and never leaks tokens externally", async () => {
    const headers = await communityAuthHeaders({ Authorization: "Bearer oauth-token" });
    expect(headers.get("Authorization")).toBe("Bearer oauth-token");
    expect(headers.get("X-Community-Token")).toBe("community-token");
    expect(headers.get("X-Rauh-Admin-Token")).toBe("verified-rauh-token");
    expect(isOwnedApiRequest("https://preview.example.test/api/trpc/communityUsers.me")).toBe(true);
    expect(isOwnedApiRequest("https://preview.example.test.attacker.invalid/api/trpc/test")).toBe(false);
    expect(isOwnedApiRequest("https://preview.example.test/assets/public.mp3")).toBe(false);
    const transport = vi.fn().mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", transport);
    await authenticatedFetch("https://cdn.example.test/public.mp3");
    expect(transport).toHaveBeenLastCalledWith("https://cdn.example.test/public.mp3", undefined);
    await authenticatedFetch("https://preview.example.test/api/trpc/communityUsers.list");
    const init = transport.mock.calls[1][1] as RequestInit;
    expect(new Headers(init.headers).get("Authorization")).toBe("Bearer verified-rauh-token");
    expect(init.credentials).toBe("omit"); expect(init.redirect).toBe("error"); expect(init.cache).toBe("no-store");
  });
  it("guards the premium child before old content can mount, rechecking focus and foreground", () => {
    const premium = source("app/community-premium.tsx");
    expect(premium).toContain("await getCommunityMe()"); expect(premium).toContain("useFocusEffect");
    expect(premium.indexOf("if (!focused || !authorized)")).toBeLessThan(premium.indexOf("return <CommunityPremiumContent />"));
    expect(premium).toContain("AppState.addEventListener");
    expect(premium).not.toContain("files.manuscdn.com"); expect(premium).not.toContain("lara_meditationen");
  });
  it("has no local password checking, recovery mutation or registration bypass", () => {
    const screen = source("app/(tabs)/community.tsx");
    expect(screen).not.toContain("community_current_user"); expect(screen).not.toContain("community_users");
    expect(screen).not.toContain("communityUsers.create"); expect(screen).not.toContain("email.sendPasswordReset");
    expect(screen).not.toContain("found.password"); expect(screen).not.toContain("lara_meditationen");
    expect(screen).toContain("loginCommunity"); expect(screen).toContain("const isAdmin = false");
    const session = source("lib/community-session.ts");
    expect(session).toContain("SecureStore.setItemAsync");
    expect(session).not.toContain("multiRemove");
    expect(session).not.toContain("community_current_user");
    expect(session).not.toContain("community_users");
    expect(source("lib/community-auth-fetch.ts")).toContain("url.origin === new URL(origin).origin");
  });
});
