import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { scryptSync } from "node:crypto";
import { URL } from "node:url";
import {
  applyPreparedCombinedPasswordMigration as apply,
  prepareCombinedPasswordMigration as prepare,
  combinedPasswordMigrationMain as main,
  type CombinedMigrationConnection,
  type CombinedPasswordMigrationPlan,
} from "../scripts/security-combined-password-migration";
import { hashCommunityPassword, isCommunityPasswordHash, verifyCommunityPassword } from "../server/community-password";
import { verifyJournalPassword } from "../server/security-rest-auth";

// CLI fixtures never touch disk. Only the supplied export read is mocked.
const file = vi.hoisted(() => ({ readFile: vi.fn() }));
vi.mock("node:fs/promises", () => ({ readFile: file.readFile }));
type Table = "community_users" | "seelenjournal_clients";
type Row = { id: number; password: string; [column: string]: unknown };
type Data = Record<Table, Row[]>;
const TABLES: Table[] = ["community_users", "seelenjournal_clients"];
const safeHash = hashCommunityPassword("synthetic-existing-only");
const alternateHash = hashCommunityPassword("synthetic-alternative-only");
const legacySalt = "01".repeat(16);
const legacyHash = `scrypt$${legacySalt}$${scryptSync("synthetic-legacy-only", legacySalt, 32, { N: 16384, r: 8, p: 1 }).toString("hex")}`;
const SENSITIVE_MARKER = "SYNTHETIC_DRIVER_DETAIL_NEVER_SURFACE";
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
function fixture(): Data {
  return {
    community_users: [
      { id: 1, password: "synthetic-community-only", name: "fixture", email: "fixture@example.invalid", role: "member", isActive: 1, content: "untouched" },
      { id: 7, password: safeHash, name: "fixture-existing", note: "unchanged" },
    ],
    seelenjournal_clients: [
      { id: 1, password: "短🔐", name: "fixture-journal", email: "journal@example.invalid", internalNote: "unchanged", isActive: 0 },
      { id: 23, password: legacyHash, name: "fixture-legacy", readingDate: "synthetic-date" },
    ],
  };
}
/** No DB import/client. Staged copies mimic a transactional dedicated connection.
 * SELECT/UPDATE grammar is intentionally strict; unexpected SQL fails the test.
 */
class FakeConnection implements CombinedMigrationConnection {
  rows: Data;
  backup?: Data;
  active = false;
  isolated = false;
  locks = new Set<Table>();
  events: string[] = [];
  onEvent?: (event: string, db: FakeConnection) => void;
  constructor(rows = fixture()) { this.rows = clone(rows); }
  event(event: string) { this.events.push(event); this.onEvent?.(event, this); }
  snapshot() { return clone(this.rows); }
  beginTransaction = vi.fn(async () => {
    this.event("begin");
    if (this.active || !this.isolated) throw new Error(SENSITIVE_MARKER);
    this.active = true;
    this.backup = this.snapshot();
  });
  execute = vi.fn(async (sql: string, params?: unknown[]): Promise<[unknown, unknown]> => {
    if (sql === "SET TRANSACTION ISOLATION LEVEL SERIALIZABLE") {
      this.event("isolation");
      if (this.active) throw new Error(SENSITIVE_MARKER);
      this.isolated = true;
      return [{}, []];
    }
    if (!this.active) throw new Error(SENSITIVE_MARKER);
    const select = /^SELECT id, password FROM (community_users|seelenjournal_clients) FORCE INDEX \(PRIMARY\) ORDER BY id FOR UPDATE$/.exec(sql);
    if (select) {
      const table = select[1] as Table;
      this.event(`read:${table}`);
      this.locks.add(table);
      return [this.rows[table].map(({ id, password }) => ({ id, password })), []];
    }
    const update = /^UPDATE (community_users|seelenjournal_clients) SET password = \? WHERE id = \? AND BINARY password = BINARY \?$/.exec(sql);
    if (update) {
      if (this.locks.size !== 2 || params?.length !== 3) throw new Error(SENSITIVE_MARKER);
      const table = update[1] as Table;
      this.event(`update:${table}`);
      const [next, id, previous] = params!;
      const row = this.rows[table].find(row => row.id === id && row.password === previous);
      if (row) row.password = next as string;
      return [{ affectedRows: row ? 1 : 0 }, []];
    }
    throw new Error(SENSITIVE_MARKER);
  });
  commit = vi.fn(async () => { this.event("commit"); this.active = false; this.locks.clear(); this.isolated = false; });
  rollback = vi.fn(async () => {
    this.event("rollback");
    if (this.backup) this.rows = clone(this.backup);
    this.active = false; this.locks.clear(); this.isolated = false;
  });
}
let log: ReturnType<typeof vi.spyOn>;
let errorLog: ReturnType<typeof vi.spyOn>;
let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  file.readFile.mockReset();
  log = vi.spyOn(console, "log").mockImplementation(() => {});
  errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
  fetchMock = vi.fn(() => { throw new Error(SENSITIVE_MARKER); });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  expect(fetchMock).not.toHaveBeenCalled();
  vi.restoreAllMocks(); vi.unstubAllGlobals();
});
async function rejected(action: Promise<unknown>): Promise<Error> {
  let failure: unknown;
  try { await action; } catch (error) { failure = error; }
  expect(failure instanceof Error).toBe(true);
  const error = failure as Error;
  const visible = `${error.message}\n${error.stack ?? ""}\n${JSON.stringify(error)}`;
  // Only booleans in sensitive assertions: no fixture passwords/hashes printed on failure.
  expect(visible.includes(SENSITIVE_MARKER)).toBe(false);
  expect(visible.includes(safeHash)).toBe(false);
  expect(visible.includes("fixture@example.invalid")).toBe(false);
  expect(visible.includes("synthetic-community-only")).toBe(false);
  expect("cause" in error).toBe(false);
  return error;
}
async function assertRollback(db: FakeConnection, plan: CombinedPasswordMigrationPlan, original = db.snapshot()) {
  await rejected(apply(db, plan));
  expect(db.beginTransaction).toHaveBeenCalledOnce();
  expect(db.rollback).toHaveBeenCalledOnce();
  expect(db.commit).not.toHaveBeenCalled();
  expect(equal(db.snapshot(), original)).toBe(true);
  expect(log).not.toHaveBeenCalled();
  expect(errorLog).not.toHaveBeenCalled();
}

describe("combined migration: offline plan and exact full-inventory fingerprints", () => {
  it("keeps only ids/fingerprints/new hashes, includes unchanged safe accounts, and never mutates the export", async () => {
    const input = fixture(), original = clone(input);
    input.community_users.reverse();
    const plan = prepare(input);
    expect(plan.version).toBe(1);
    for (const table of TABLES) {
      const part = plan.tables[table];
      expect(part.total).toBe(2); expect(part.alreadyHashed).toBe(1);
      expect(part.rows.length).toBe(2);
      expect(part.inventorySha256.length).toBe(64);
      expect(part.rows.every(row => Object.keys(row).every(key => ["id", "beforeSha256", "afterHash"].includes(key)))).toBe(true);
      expect(part.rows[1].afterHash === undefined).toBe(true);
    }
    const serialized = JSON.stringify(plan);
    expect(["synthetic-community-only", "短🔐", "fixture@example.invalid", "internalNote", safeHash, legacyHash].some(value => serialized.includes(value))).toBe(false);
    expect(await verifyCommunityPassword(original.community_users[0].password, plan.tables.community_users.rows[0].afterHash)).toBe(true);
    expect(await verifyJournalPassword(original.seelenjournal_clients[0].password, plan.tables.seelenjournal_clients.rows[0].afterHash)).toBe(true);
    expect(equal(input.community_users, original.community_users.slice().reverse())).toBe(true);
    expect(equal(input.seelenjournal_clients, original.seelenjournal_clients)).toBe(true);
    expect(log).not.toHaveBeenCalled();
  });
  it.each([
    ["missing population", {}],
    ["missing journal", { community_users: [] }],
    ["wrong id column", { community_users: [], seelenjournal_clients: [{ clientId: 1, password: "synthetic" }] }],
    ["empty password", { community_users: [], seelenjournal_clients: [{ id: 1, password: "" }] }],
    ["duplicate id", { community_users: [], seelenjournal_clients: [{ id: 1, password: "a" }, { id: 1, password: "b" }] }],
    ["unsafe id", { community_users: [{ id: Number.MAX_SAFE_INTEGER + 1, password: "a" }], seelenjournal_clients: [] }],
    ["null row", { community_users: [null], seelenjournal_clients: [] }],
    ["overlength", { community_users: [{ id: 1, password: "a".repeat(256) }], seelenjournal_clients: [] }],
  ])("rejects malformed export: %s", (_label, input) => {
    let failed = false; try { prepare(input); } catch { failed = true; }
    expect(failed).toBe(true);
  });
  it.each([
    ["scrypt", "scrypt$broken"], ["scrypt-version", "scrypt-v9$broken"],
    ["argon", "$argon2id$unsupported"], ["bcrypt", "$2b$unsupported"],
    ["pbkdf2", "pbkdf2_sha256$unsupported"], ["sha", "sha512$unsupported"],
    ["ldap", "{SSHA}unsupported"], ["hex", "a".repeat(64)],
  ])("rejects ambiguous/unsupported hash encoding: %s", (_label, password) => {
    for (const table of TABLES) {
      const input = fixture(); input[table][0].password = password;
      let failed = false; try { prepare(input); } catch { failed = true; }
      expect(failed).toBe(true);
    }
  });
});

describe("one atomic injected transaction, no real connection", () => {
  it("locks BOTH full primary ranges before updates, retains all original logins, commits ONCE, touches ONLY password", async () => {
    const db = new FakeConnection(), original = db.snapshot();
    const plan = prepare(original);
    const result = await apply(db, plan);
    expect(equal(result, { migrated: { community_users: 1, seelenjournal_clients: 1 } })).toBe(true);
    expect(db.beginTransaction).toHaveBeenCalledOnce(); expect(db.commit).toHaveBeenCalledOnce(); expect(db.rollback).not.toHaveBeenCalled();
    expect(equal(db.events, ["isolation", "begin", "read:community_users", "read:seelenjournal_clients", "update:community_users", "update:seelenjournal_clients", "read:community_users", "read:seelenjournal_clients", "commit"])).toBe(true);
    for (const table of TABLES) {
      const current = db.snapshot()[table];
      expect(current.length).toBe(original[table].length);
      for (let index = 0; index < current.length; index++) {
        const { password: previous, ...beforeFields } = original[table][index];
        const { password: next, ...afterFields } = current[index];
        expect(equal(beforeFields, afterFields)).toBe(true);
        expect(isCommunityPasswordHash(next)).toBe(true);
        if (isCommunityPasswordHash(previous)) expect(previous === next).toBe(true);
        else expect(await verifyCommunityPassword(previous, next)).toBe(true);
      }
    }
    expect(await verifyCommunityPassword("synthetic-existing-only", db.rows.community_users[1].password)).toBe(true);
    expect(await verifyJournalPassword("synthetic-legacy-only", db.rows.seelenjournal_clients[1].password)).toBe(true);
    expect(log).not.toHaveBeenCalled(); expect(errorLog).not.toHaveBeenCalled();
  });
  it("verifies every original, not just the first plaintext password per population", async () => {
    const input = fixture();
    input.community_users.push({ id: 101, password: "synthetic-second-community" });
    input.seelenjournal_clients.push({ id: 103, password: "synthetic-second-journal" });
    const db = new FakeConnection(input), plan = prepare(input);
    plan.tables.seelenjournal_clients.rows[2].afterHash = alternateHash;
    await assertRollback(db, plan, input);
    expect(db.events.filter(event => event.startsWith("update:")).length).toBe(4);
  });
  it("rolls back Community too when the Journal update fails", async () => {
    const db = new FakeConnection(), original = db.snapshot(), plan = prepare(original);
    db.onEvent = event => { if (event === "update:seelenjournal_clients") throw new Error(SENSITIVE_MARKER); };
    await assertRollback(db, plan, original);
    expect(db.events.indexOf("update:community_users") < db.events.indexOf("rollback")).toBe(true);
  });
  it.each(["community_users", "seelenjournal_clients"] as const)("rejects a wrong-but-safe planned hash through original-password verification: %s", async table => {
    const db = new FakeConnection(), plan = prepare(db.snapshot());
    plan.tables[table].rows[0].afterHash = alternateHash;
    await assertRollback(db, plan);
    expect(db.events.includes("update:seelenjournal_clients")).toBe(true);
  });
  it.each(["add", "remove", "replace-id", "plaintext-change", "safe-hash-change", "duplicate-id", "unknown-hash"])("aborts on snapshot drift without writing: %s", async change => {
    for (const table of TABLES) {
      const input = fixture(), plan = prepare(input), changed = clone(input);
      if (change === "add") changed[table].push({ id: 99, password: "synthetic-new" });
      if (change === "remove") changed[table].pop();
      if (change === "replace-id") changed[table][1].id = 98;
      if (change === "plaintext-change") changed[table][0].password = "synthetic-changed";
      if (change === "safe-hash-change") changed[table][1].password = alternateHash;
      if (change === "duplicate-id") changed[table][1].id = changed[table][0].id;
      if (change === "unknown-hash") changed[table][0].password = "scrypt-v9$unsupported";
      const db = new FakeConnection(changed);
      await assertRollback(db, plan, changed);
      expect(db.events.some(event => event.startsWith("update:"))).toBe(false);
    }
  });
  it("rolls back on a zero affectedRows optimistic predicate", async () => {
    const db = new FakeConnection(), plan = prepare(db.snapshot());
    const execute = db.execute.getMockImplementation()!;
    db.execute.mockImplementation(async (sql, params) => sql.startsWith("UPDATE seelenjournal_clients") ? [{ affectedRows: 0 }, []] : execute(sql, params));
    await assertRollback(db, plan);
  });
  it.each(["substitute", "remove", "insert", "safe-change", "plaintext", "replace-id"])("rolls back both populations on final read-back drift: %s", async change => {
    const db = new FakeConnection(), plan = prepare(db.snapshot());
    let reads = 0;
    db.onEvent = event => {
      if (event !== "read:seelenjournal_clients" || ++reads !== 2) return;
      if (change === "substitute") db.rows.seelenjournal_clients[0].password = alternateHash;
      if (change === "remove") db.rows.seelenjournal_clients.pop();
      if (change === "insert") db.rows.seelenjournal_clients.push({ id: 99, password: safeHash });
      if (change === "safe-change") db.rows.seelenjournal_clients[1].password = alternateHash;
      if (change === "plaintext") db.rows.seelenjournal_clients[0].password = "synthetic-new-plaintext";
      if (change === "replace-id") db.rows.seelenjournal_clients[1].id = 99;
    };
    await assertRollback(db, plan);
  });
  it.each(["community_users", "seelenjournal_clients"] as const)("rolls back all updates if final read fails: %s", async table => {
    const db = new FakeConnection(), plan = prepare(db.snapshot());
    let reads = 0;
    db.onEvent = event => { if (event === `read:${table}` && ++reads === 2) throw new Error(SENSITIVE_MARKER); };
    await assertRollback(db, plan);
    expect(db.events.includes("update:seelenjournal_clients")).toBe(true);
  });
  it.each(["read:community_users", "read:seelenjournal_clients", "update:community_users"])("sanitizes driver errors and rolls back: %s", async failure => {
    const db = new FakeConnection(), plan = prepare(db.snapshot());
    db.onEvent = event => { if (event === failure) throw new Error(SENSITIVE_MARKER); };
    await assertRollback(db, plan);
  });
  it("does not mask commit uncertainty or rollback failure with a success claim or driver detail", async () => {
    const db = new FakeConnection(), plan = prepare(db.snapshot());
    db.onEvent = event => { if (event === "commit" || event === "rollback") throw new Error(SENSITIVE_MARKER); };
    const error = await rejected(apply(db, plan));
    expect(db.commit).toHaveBeenCalledOnce(); expect(db.rollback).toHaveBeenCalledOnce();
    expect(error.message.includes("separat bestätigen")).toBe(true);
    expect(log).not.toHaveBeenCalled(); expect(errorLog).not.toHaveBeenCalled();
  });
  it("attempts whole-transaction rollback after a failed commit without leaking or claiming success", async () => {
    const db = new FakeConnection(), original = db.snapshot(), plan = prepare(original);
    db.onEvent = event => { if (event === "commit") throw new Error(SENSITIVE_MARKER); };
    await rejected(apply(db, plan));
    expect(db.commit).toHaveBeenCalledOnce(); expect(db.rollback).toHaveBeenCalledOnce();
    expect(equal(db.snapshot(), original)).toBe(true);
  });
  it("sanitizes begin failure and attempts rollback", async () => {
    const db = new FakeConnection(), plan = prepare(db.snapshot());
    db.onEvent = event => { if (event === "begin") throw new Error(SENSITIVE_MARKER); };
    await rejected(apply(db, plan));
    expect(db.rollback).toHaveBeenCalledOnce(); expect(db.commit).not.toHaveBeenCalled();
  });
  it("fails closed before begin when SERIALIZABLE cannot be established", async () => {
    const db = new FakeConnection(), plan = prepare(db.snapshot());
    db.onEvent = event => { if (event === "isolation") throw new Error(SENSITIVE_MARKER); };
    await rejected(apply(db, plan));
    expect(db.beginTransaction).not.toHaveBeenCalled(); expect(db.commit).not.toHaveBeenCalled();
  });
  it.each(["version", "inventory", "negative-count", "duplicate", "bad-hash", "missing-table"])("rejects tampered plans before any connection call: %s", async change => {
    const db = new FakeConnection(), plan = prepare(db.snapshot());
    if (change === "version") (plan as { version: number }).version = 2;
    if (change === "inventory") plan.tables.community_users.inventorySha256 = "f".repeat(64);
    if (change === "negative-count") plan.tables.community_users.total = -1;
    if (change === "duplicate") plan.tables.community_users.rows[1].id = 1;
    if (change === "bad-hash") plan.tables.seelenjournal_clients.rows[0].afterHash = "scrypt$broken";
    if (change === "missing-table") delete (plan.tables as Partial<typeof plan.tables>).seelenjournal_clients;
    await rejected(apply(db, plan));
    expect(db.execute).not.toHaveBeenCalled(); expect(db.beginTransaction).not.toHaveBeenCalled();
  });
  it("copies the plan before awaits so caller mutation cannot change writes", async () => {
    const db = new FakeConnection(), plan = prepare(db.snapshot());
    db.onEvent = event => { if (event === "begin") plan.tables.seelenjournal_clients.rows[0].afterHash = alternateHash; };
    await apply(db, plan);
    expect(await verifyJournalPassword("短🔐", db.rows.seelenjournal_clients[0].password)).toBe(true);
  });
  it("is idempotent with a fresh plan; stale plaintext plan fails closed without rehashing", async () => {
    const db = new FakeConnection(), first = prepare(db.snapshot());
    await apply(db, first);
    const migrated = db.snapshot(), second = prepare(migrated);
    const result = await apply(db, second);
    expect(equal(result, { migrated: { community_users: 0, seelenjournal_clients: 0 } })).toBe(true);
    expect(equal(db.snapshot(), migrated)).toBe(true);
    expect(db.events.filter(event => event.startsWith("update:")).length).toBe(2);
    await rejected(apply(db, first));
    expect(db.commit).toHaveBeenCalledTimes(2); expect(db.rollback).toHaveBeenCalledOnce();
    expect(equal(db.snapshot(), migrated)).toBe(true);
  });
  it("locks and commits empty populations with no updates", async () => {
    const db = new FakeConnection({ community_users: [], seelenjournal_clients: [] });
    const result = await apply(db, prepare(db.snapshot()));
    expect(equal(result, { migrated: { community_users: 0, seelenjournal_clients: 0 } })).toBe(true);
    expect(db.events.filter(event => event.startsWith("read:")).length).toBe(4);
    expect(db.events.some(event => event.startsWith("update:"))).toBe(false);
    expect(db.commit).toHaveBeenCalledOnce();
  });
});

describe("count-only offline CLI without env, network, DB clients or file writes", () => {
  it("prints ONLY anonymous counts from a mocked supplied export and no sensitive plans", async () => {
    file.readFile.mockResolvedValue(JSON.stringify(fixture()));
    await main(["--input", "/synthetic-offline-export.json"]);
    expect(file.readFile).toHaveBeenCalledOnce();
    expect(log).toHaveBeenCalledOnce();
    const output = String(log.mock.calls[0][0]);
    expect(equal(JSON.parse(output), {
      mode: "offline-count-only-dry-run",
      community_users: { total: 2, alreadyHashed: 1, toMigrate: 1 },
      seelenjournal_clients: { total: 2, alreadyHashed: 1, toMigrate: 1 },
      databaseTouched: false, filesWritten: false,
    })).toBe(true);
    expect([safeHash, legacyHash, "synthetic-community-only", "短🔐", "fixture@example.invalid", "Sha256", "afterHash", "/synthetic"].some(value => output.includes(value))).toBe(false);
    expect(errorLog).not.toHaveBeenCalled();
  });
  it.each([
    ["apply", ["--apply", "yes"]], ["plan-file", ["--input", "fixture", "--plan", "out"]],
    ["help-smuggling", ["--help", "--apply"]], ["duplicate", ["--input", "a", "--input", "b"]],
    ["missing-path", ["--input"]], ["option-path", ["--input", "--apply"]],
  ])("rejects all write/ambiguous options before reading: %s", async (_label, args) => {
    await rejected(main(args)); expect(file.readFile).not.toHaveBeenCalled(); expect(log).not.toHaveBeenCalled();
  });
  it("has help only and never opens the export in help mode", async () => {
    await main([]); await main(["--help"]);
    expect(log).toHaveBeenCalledTimes(2); expect(file.readFile).not.toHaveBeenCalled();
  });
  it.each(["read", "parse", "format"])("sanitizes offline errors: %s", async failure => {
    if (failure === "read") file.readFile.mockRejectedValue(new Error(SENSITIVE_MARKER));
    if (failure === "parse") file.readFile.mockResolvedValue(`{"${SENSITIVE_MARKER}":`);
    if (failure === "format") file.readFile.mockResolvedValue(JSON.stringify({ private: SENSITIVE_MARKER }));
    await rejected(main(["--input", "/synthetic-offline-export.json"]));
    expect(log).not.toHaveBeenCalled(); expect(errorLog).not.toHaveBeenCalled();
  });
  it("audits the standalone module's runtime import allowlist and absence of write/network/app hooks", () => {
    const source = readFileSync(new URL("../scripts/security-combined-password-migration.ts", import.meta.url), "utf8");
    const imports = [...source.matchAll(/^import .* from "([^"]+)";/gm)].map(match => match[1]);
    expect(equal(imports, ["node:crypto", "node:fs/promises", "node:path", "node:url", "../server/community-password"])).toBe(true);
    expect(/\b(?:writeFile|appendFile|createWriteStream|connect|createConnection|createPool|fetch|dotenv|process\.env|require)\s*[.(]/.test(source)).toBe(false);
    expect(/\b(?:import|require)\s*\(/.test(source)).toBe(false);
    const helper = readFileSync(new URL("../server/community-password.ts", import.meta.url), "utf8");
    const helperImports = [...helper.matchAll(/^import .* from "([^"]+)";/gm)].map(match => match[1]);
    expect(equal(helperImports, ["node:crypto"])).toBe(true);
    const config = readFileSync(new URL("../vitest.security-release.config.ts", import.meta.url), "utf8");
    expect(config.includes('envDir: "/dev/null"')).toBe(true);
  });
});
