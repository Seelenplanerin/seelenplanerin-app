import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => {
  const builder: any = {};
  for (const key of ["from", "where", "orderBy", "limit", "values", "set"]) builder[key] = vi.fn(() => builder);
  builder.then = (resolve: (value: unknown) => unknown) => Promise.resolve([{ insertId: 42 }]).then(resolve);
  const db = { select: vi.fn((_columns?: Record<string, unknown>) => builder), insert: vi.fn(() => builder), update: vi.fn(() => builder), delete: vi.fn(() => builder) };
  return { builder, db, pool: { on: vi.fn(), end: vi.fn() }, createPool: vi.fn(), drizzle: vi.fn() };
});
vi.mock("mysql2/promise", () => ({ default: { createPool: mock.createPool } }));
vi.mock("drizzle-orm/mysql2", () => ({ drizzle: mock.drizzle }));
import { createCommunityUser, updateCommunityUser, getAllCommunityUsers, getCommunityUsersWithEmailConsent, getCommunityQuestionsByEmail, resetDb } from "../server/db";
import { hashCommunityPassword, verifyCommunityPassword } from "../server/community-password";
beforeEach(() => {
  resetDb();
  vi.clearAllMocks();
  vi.stubEnv("DATABASE_URL", "mysql://test:test@invalid.example.test/test");
  mock.createPool.mockReturnValue(mock.pool);
  mock.drizzle.mockReturnValue(mock.db);
});
afterEach(() => { vi.unstubAllEnvs(); });
describe("account DB helpers with inert driver only", () => {
  it("hashes even direct helper plaintext inserts and preserves approved hashes", async () => {
    await createCommunityUser({ email: "MEMBER@example.test", name: "Test", password: "direct-test-password" });
    const data = mock.builder.values.mock.calls[0][0];
    expect(data.email).toBe("member@example.test");
    expect(await verifyCommunityPassword("direct-test-password", data.password)).toBe(true);
    const hash = hashCommunityPassword("already-hashed-test-password");
    await createCommunityUser({ email: "member2@example.test", name: "Test", password: hash });
    expect(mock.builder.values.mock.calls[1][0].password).toBe(hash);
  });
  it("hashes direct password updates and ignores injected role/token columns", async () => {
    await updateCommunityUser("member@example.test", { password: "direct-test-update", name: "Updated", role: "admin", providerToken: "SECRET" } as any);
    const update = mock.builder.set.mock.calls[0][0];
    expect(await verifyCommunityPassword("direct-test-update", update.password)).toBe(true);
    expect(Object.keys(update)).toEqual(["password", "name"]);
  });
  it("never selects passwords for admin profile lists or broadcast recipients", async () => {
    await getAllCommunityUsers();
    const columns = mock.db.select.mock.calls[0][0]!;
    expect(Object.keys(columns)).not.toContain("password");
    expect(Object.keys(columns)).not.toContain("providerToken");
    await getCommunityUsersWithEmailConsent();
    expect(Object.keys(mock.db.select.mock.calls[1][0]!)).toEqual(["email", "name"]);
  });
  it("requires a server identity and issues an owner WHERE predicate for QA", async () => {
    await expect(getCommunityQuestionsByEmail(" ")).rejects.toThrow("Verifizierte Identität");
    expect(mock.createPool).not.toHaveBeenCalled();
    await getCommunityQuestionsByEmail("MEMBER@example.test");
    expect(mock.builder.where).toHaveBeenCalledOnce();
  });
});
