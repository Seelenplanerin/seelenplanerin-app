import { afterEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { preparePasswordMigration, applyPreparedPasswordMigration, offlineMigrationMain, type MigrationConnection } from "../scripts/security-community-password-migration";
import { hashCommunityPassword, isCommunityPasswordHash, verifyCommunityPassword } from "../server/community-password";
const hash = hashCommunityPassword("existing-test-password");
function connection(initial = [{ id: 1, password: "legacy-test-password" }, { id: 2, password: hash }]) {
  let rows = initial.map(row => ({ ...row }));
  let original = rows.map(row => ({ ...row }));
  const db = {
    beginTransaction: vi.fn(async () => { original = rows.map(row => ({ ...row })); }),
    execute: vi.fn(async (sql: string, params?: unknown[]): Promise<[unknown, unknown]> => {
      if (sql === "SELECT id, password FROM community_users ORDER BY id FOR UPDATE") return [rows.map(row => ({ ...row })), []];
      if (sql.startsWith("UPDATE community_users SET password")) {
        const [next, id, before] = params!;
        const row = rows.find(row => row.id === id && row.password === before);
        if (row) row.password = next as string;
        return [{ affectedRows: row ? 1 : 0 }, []];
      }
      if (sql === "SELECT password FROM community_users") return [rows.map(({ password }) => ({ password })), []];
      throw new Error("Unexpected SQL in mock");
    }),
    commit: vi.fn(async () => {}),
    rollback: vi.fn(async () => { rows = original.map(row => ({ ...row })); }),
    snapshot: () => rows.map(row => ({ ...row })),
  };
  return db;
}
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
describe("offline password migration without live DB connections", () => {
  it("prepares hashes only, no plaintext/email fields, and preserves existing valid hashes", async () => {
    const plan = preparePasswordMigration([{ id: 1, email: "not-exported@example.test", password: "legacy-test-password" }, { id: 2, password: hash }]);
    expect(plan.total).toBe(2);
    expect(plan.alreadyHashed).toBe(1);
    expect(plan.rows).toHaveLength(1);
    expect(plan.rows[0].beforeSha256).toBe(createHash("sha256").update("legacy-test-password").digest("hex"));
    expect(await verifyCommunityPassword("legacy-test-password", plan.rows[0].afterHash)).toBe(true);
    expect(JSON.stringify(plan)).not.toMatch(/legacy-test-password|not-exported@example/);
  });
  it("atomically applies a full plan with binary optimistic predicates and final no-plaintext assertion", async () => {
    const db = connection();
    const plan = preparePasswordMigration(db.snapshot());
    await expect(applyPreparedPasswordMigration(db, plan)).resolves.toEqual({ migrated: 1 });
    expect(db.beginTransaction).toHaveBeenCalledOnce();
    expect(db.execute).toHaveBeenCalledWith("UPDATE community_users SET password = ? WHERE id = ? AND BINARY password = BINARY ?", [plan.rows[0].afterHash, 1, "legacy-test-password"]);
    expect(db.snapshot().every(row => isCommunityPasswordHash(row.password))).toBe(true);
    expect(db.commit).toHaveBeenCalledOnce();
    expect(db.rollback).not.toHaveBeenCalled();
  });
  it("rolls back all updates when the account password changed after export", async () => {
    const db = connection();
    const plan = preparePasswordMigration(db.snapshot());
    const changed = connection([{ id: 1, password: "concurrent-change" }, { id: 2, password: hash }]);
    await expect(applyPreparedPasswordMigration(changed, plan)).rejects.toThrow("Passwortmigration abgebrochen");
    expect(changed.rollback).toHaveBeenCalledOnce();
    expect(changed.commit).not.toHaveBeenCalled();
    expect(changed.snapshot()[0].password).toBe("concurrent-change");
  });
  it("rolls back if the optimistic update loses or if a new plaintext account appears", async () => {
    const db = connection();
    const plan = preparePasswordMigration(db.snapshot());
    const real = db.execute.getMockImplementation()!;
    db.execute.mockImplementation(async (sql, params) => sql.startsWith("UPDATE ") ? [{ affectedRows: 0 }, []] : real(sql, params));
    await expect(applyPreparedPasswordMigration(db, plan)).rejects.toThrow("Passwortmigration abgebrochen");
    expect(db.rollback).toHaveBeenCalledOnce();
    expect(db.commit).not.toHaveBeenCalled();
    const more = connection([{ id: 1, password: "legacy-test-password" }, { id: 2, password: hash }, { id: 3, password: "new-plaintext" }]);
    await expect(applyPreparedPasswordMigration(more, plan)).rejects.toThrow("Passwortmigration abgebrochen");
    expect(more.commit).not.toHaveBeenCalled();
  });
  it("rolls back on driver failures without leaking query/password text", async () => {
    const db = connection();
    const plan = preparePasswordMigration(db.snapshot());
    db.execute.mockRejectedValueOnce(new Error("SECRET_QUERY_PASSWORD"));
    await expect(applyPreparedPasswordMigration(db, plan)).rejects.not.toThrow("SECRET_QUERY_PASSWORD");
    expect(db.rollback).toHaveBeenCalledOnce();
  });
  it("rejects malformed/duplicate exports and unknown password hash formats before transactions", () => {
    expect(() => preparePasswordMigration([{ id: 1, password: "" }])).toThrow();
    expect(() => preparePasswordMigration([{ id: 1, password: "a" }, { id: 1, password: "b" }])).toThrow();
    expect(() => preparePasswordMigration([{ id: 1, password: "scrypt$broken" }])).toThrow();
    expect(() => preparePasswordMigration([{ id: 1, password: "$argon2id$unknown" }])).toThrow();
  });
  it("defaults to a count-only dry run and writes requested plan exclusively with mode 0600", async () => {
    vi.stubGlobal("fetch", vi.fn(() => { throw new Error("NETWORK FORBIDDEN"); }));
    const folder = await mkdtemp(join(process.cwd(), ".security-trpc-fixture-"));
    const input = join(folder, "fixture.json"), output = join(folder, "plan.json");
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      await writeFile(input, JSON.stringify([{ id: 1, password: "test-fixture-not-real" }]), { mode: 0o600 });
      await offlineMigrationMain(["--input", input]);
      expect(log).toHaveBeenLastCalledWith(JSON.stringify({ mode: "offline-dry-run", total: 1, alreadyHashed: 0, toMigrate: 1, planWritten: false, databaseTouched: false }));
      await offlineMigrationMain(["--input", input, "--plan", output]);
      expect((await stat(output)).mode & 0o777).toBe(0o600);
      expect(await readFile(output, "utf8")).not.toContain("test-fixture-not-real");
      await expect(offlineMigrationMain(["--input", input, "--plan", output])).rejects.toThrow();
      await expect(offlineMigrationMain(["--apply", "yes"])).rejects.toThrow();
      expect(globalThis.fetch).not.toHaveBeenCalled();
      expect(JSON.stringify(log.mock.calls)).not.toContain("test-fixture-not-real");
    } finally { await rm(folder, { recursive: true, force: true }); }
  });
});
