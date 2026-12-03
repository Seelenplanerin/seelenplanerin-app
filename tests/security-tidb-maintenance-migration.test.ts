import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { URL } from "node:url";
import {
  applyPreparedTiDBMaintenancePasswordMigration as apply,
  prepareCombinedPasswordMigration as prepare,
  type TiDBMaintenanceMigrationConnection,
  type CombinedPasswordMigrationPlan,
} from "../scripts/security-combined-password-migration";
import { hashCommunityPassword, isCommunityPasswordHash, verifyCommunityPassword } from "../server/community-password";

type Table = "community_users" | "seelenjournal_clients";
type Row = { id: number; password: string; [column: string]: unknown };
type Data = Record<Table, Row[]>;
const TABLES: Table[] = ["community_users", "seelenjournal_clients"];
const MARKER = "SYNTHETIC_PRIVATE_DRIVER_OR_GUARD_DETAIL";
const safeHash = hashCommunityPassword("synthetic-existing-only");
const wrongHash = hashCommunityPassword("synthetic-wrong-only");
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
function fixture(): Data {
  return {
    community_users: [
      { id: 1, password: "synthetic-community-only", role: "member", name: "synthetic-only", note: "unchanged" },
      { id: 7, password: safeHash, isActive: 1 },
      { id: 13, password: "synthetic-second-community" },
    ],
    seelenjournal_clients: [
      { id: 1, password: "短🔐", isActive: 0, email: "synthetic@example.invalid", note: "unchanged" },
      { id: 9, password: safeHash },
      { id: 23, password: "synthetic-second-journal" },
    ],
  };
}
/** Strict in-memory SQL protocol. NO server, gap locks, or real writer exclusion
 * is simulated or claimed. Only transaction staging and row CAS are modeled.
 */
class FakeTiDBConnection implements TiDBMaintenanceMigrationConnection {
  rows: Data;
  backup?: Data;
  active = false;
  isolated = false;
  scans = new Set<Table>();
  events: string[] = [];
  onEvent?: (event: string, db: FakeTiDBConnection) => void;
  constructor(input = fixture()) { this.rows = clone(input); }
  snapshot() { return clone(this.rows); }
  event(event: string) { this.events.push(event); this.onEvent?.(event, this); }
  execute = vi.fn(async (sql: string, params?: unknown[]): Promise<[unknown, unknown]> => {
    if (sql === "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ") {
      this.event("isolation:rr");
      if (this.active || params !== undefined) throw new Error(MARKER);
      this.isolated = true;
      return [{}, []];
    }
    if (sql === "BEGIN PESSIMISTIC") {
      this.event("begin:pessimistic");
      if (this.active || !this.isolated || params !== undefined) throw new Error(MARKER);
      this.active = true;
      this.backup = this.snapshot();
      return [{}, []];
    }
    if (!this.active) throw new Error(MARKER);
    const select = /^SELECT id, password FROM (community_users|seelenjournal_clients) FORCE INDEX \(PRIMARY\) ORDER BY id FOR UPDATE$/.exec(sql);
    if (select) {
      const table = select[1] as Table;
      this.event(`read:${table}`);
      this.scans.add(table);
      return [this.rows[table].map(({ id, password }) => ({ id, password })), []];
    }
    const update = /^UPDATE (community_users|seelenjournal_clients) SET password = \? WHERE id = \? AND BINARY password = BINARY \?$/.exec(sql);
    if (update) {
      const table = update[1] as Table;
      this.event(`update:${table}`);
      if (this.scans.size !== 2 || params?.length !== 3) throw new Error(MARKER);
      const [password, id, previous] = params!;
      const row = this.rows[table].find(row => row.id === id && row.password === previous);
      if (row) row.password = password as string;
      return [{ affectedRows: row ? 1 : 0 }, []];
    }
    throw new Error(MARKER);
  });
  commit = vi.fn(async () => {
    this.event("commit");
    this.active = false; this.backup = undefined; this.scans.clear(); this.isolated = false;
  });
  rollback = vi.fn(async () => {
    this.event("rollback");
    if (this.active && this.backup) this.rows = clone(this.backup);
    this.active = false; this.backup = undefined; this.scans.clear(); this.isolated = false;
  });
}
function guardFor(db: FakeTiDBConnection) {
  let calls = 0;
  return vi.fn(async () => { db.event(`guard:${++calls}`); });
}
let log: ReturnType<typeof vi.spyOn>;
let errorLog: ReturnType<typeof vi.spyOn>;
let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  log = vi.spyOn(console, "log").mockImplementation(() => {});
  errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
  fetchMock = vi.fn(() => { throw new Error(MARKER); });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  expect(fetchMock).not.toHaveBeenCalled();
  expect(log).not.toHaveBeenCalled(); expect(errorLog).not.toHaveBeenCalled();
  vi.restoreAllMocks(); vi.unstubAllGlobals();
});
async function rejected(action: Promise<unknown>): Promise<Error> {
  let failure: unknown;
  try { await action; } catch (error) { failure = error; }
  expect(failure instanceof Error).toBe(true);
  const error = failure as Error;
  const visible = `${error.message}\n${error.stack ?? ""}\n${JSON.stringify(error)}`;
  // Booleans only: assertions must never dump account/password/hash fixtures.
  expect([MARKER, safeHash, wrongHash, "synthetic-community-only", "短🔐", "synthetic@example.invalid"].some(value => visible.includes(value))).toBe(false);
  expect("cause" in error).toBe(false);
  expect(error.message.includes("Keine Releasefreigabe") || error.message.includes("keine Teilfreigabe")).toBe(true);
  return error;
}
async function assertRollback(db: FakeTiDBConnection, plan: CombinedPasswordMigrationPlan, guard = guardFor(db), original = db.snapshot()) {
  await rejected(apply(db, plan, guard));
  expect(db.rollback).toHaveBeenCalledOnce(); expect(db.commit).not.toHaveBeenCalled();
  expect(same(db.snapshot(), original)).toBe(true);
}

describe("explicit TiDB maintenance contract, no implicit MySQL fallback", () => {
  it("awaits both external guards, explicitly uses RR and BEGIN PESSIMISTIC, and commits both tables ONCE", async () => {
    const db = new FakeTiDBConnection(), original = db.snapshot(), guard = guardFor(db);
    const result = await apply(db, prepare(original), guard);
    expect(same(result, { migrated: { community_users: 2, seelenjournal_clients: 2 } })).toBe(true);
    expect(guard).toHaveBeenCalledTimes(2);
    expect(same(db.events, [
      "guard:1", "isolation:rr", "begin:pessimistic", "read:community_users", "read:seelenjournal_clients",
      "update:community_users", "update:community_users", "update:seelenjournal_clients", "update:seelenjournal_clients",
      "read:community_users", "read:seelenjournal_clients", "guard:2", "commit",
    ])).toBe(true);
    expect(db.commit).toHaveBeenCalledOnce(); expect(db.rollback).not.toHaveBeenCalled();
    expect("beginTransaction" in db).toBe(false);
    for (const table of TABLES) for (let i = 0; i < original[table].length; i++) {
      const { password: before, ...beforeFields } = original[table][i];
      const { password: after, ...afterFields } = db.rows[table][i];
      expect(same(beforeFields, afterFields)).toBe(true);
      expect(isCommunityPasswordHash(after)).toBe(true);
      if (isCommunityPasswordHash(before)) expect(before === after).toBe(true);
      else expect(await verifyCommunityPassword(before, after)).toBe(true);
    }
  });
  it("does not issue SQL until an asynchronous initial guard resolves", async () => {
    const db = new FakeTiDBConnection();
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const guard = vi.fn(async () => { await gate; });
    const action = apply(db, prepare(db.snapshot()), guard);
    expect(guard).toHaveBeenCalledOnce(); expect(db.execute).not.toHaveBeenCalled();
    release(); await action;
    expect(guard).toHaveBeenCalledTimes(2); expect(db.commit).toHaveBeenCalledOnce();
  });
  it("does not commit until an asynchronous final guard resolves", async () => {
    const db = new FakeTiDBConnection();
    let release!: () => void, reached!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const atFinal = new Promise<void>(resolve => { reached = resolve; });
    let calls = 0;
    const guard = vi.fn(async () => { if (++calls === 2) { reached(); await gate; } });
    const action = apply(db, prepare(db.snapshot()), guard);
    await atFinal;
    expect(db.commit).not.toHaveBeenCalled(); expect(db.active).toBe(true);
    release(); await action;
    expect(db.commit).toHaveBeenCalledOnce();
  });
  it.each(["throw", "reject"])("initial external guard failure rolls back without issuing SQL: %s", async kind => {
    const db = new FakeTiDBConnection();
    const guard = vi.fn((): Promise<void> => {
      if (kind === "throw") throw new Error(MARKER);
      return Promise.reject(new Error(MARKER));
    });
    await assertRollback(db, prepare(db.snapshot()), guard);
    expect(guard).toHaveBeenCalledOnce(); expect(db.execute).not.toHaveBeenCalled();
  });
  it.each([undefined, true, false])("rejects missing/boolean guard rather than accepting a tuning flag: %s", async invalid => {
    const db = new FakeTiDBConnection();
    await rejected(apply(db, prepare(db.snapshot()), invalid as unknown as ReturnType<typeof guardFor>));
    expect(db.rollback).toHaveBeenCalledOnce(); expect(db.commit).not.toHaveBeenCalled();
    expect(db.execute).not.toHaveBeenCalled();
  });
  it.each([true, false])("rejects boolean callback results, including truthy acknowledgement: %s", async result => {
    const db = new FakeTiDBConnection();
    const guard = vi.fn(async () => result) as unknown as ReturnType<typeof guardFor>;
    await assertRollback(db, prepare(db.snapshot()), guard);
    expect(db.execute).not.toHaveBeenCalled();
  });
  it("final external guard failure rolls back BOTH completed update sets", async () => {
    const db = new FakeTiDBConnection(), guard = guardFor(db);
    db.onEvent = event => { if (event === "guard:2") throw new Error(MARKER); };
    await assertRollback(db, prepare(db.snapshot()), guard);
    expect(guard).toHaveBeenCalledTimes(2);
    expect(db.events.filter(event => event.startsWith("update:")).length).toBe(4);
    expect(db.events.at(-1)).toBe("rollback");
  });
  it("final non-void guard result also aborts and rolls back both tables", async () => {
    const db = new FakeTiDBConnection(); let calls = 0;
    const guard = vi.fn(async () => ++calls === 2 ? true : undefined) as unknown as ReturnType<typeof guardFor>;
    await assertRollback(db, prepare(db.snapshot()), guard);
    expect(guard).toHaveBeenCalledTimes(2);
  });
  it.each(["isolation:rr", "begin:pessimistic"])("fails closed, attempts rollback and never retries SQL setup errors: %s", async failure => {
    const db = new FakeTiDBConnection(), guard = guardFor(db);
    db.onEvent = event => { if (event === failure) throw new Error(MARKER); };
    await assertRollback(db, prepare(db.snapshot()), guard);
    expect(db.events.filter(event => event === failure).length).toBe(1);
    expect(guard).toHaveBeenCalledOnce();
    expect(db.events.some(event => event.startsWith("read:"))).toBe(false);
  });
  it("copies the plan before the external callback can mutate it", async () => {
    const db = new FakeTiDBConnection(), plan = prepare(db.snapshot()), guard = guardFor(db);
    db.onEvent = event => { if (event === "guard:1") plan.tables.seelenjournal_clients.rows[2].afterHash = wrongHash; };
    await apply(db, plan, guard);
    expect(await verifyCommunityPassword("synthetic-second-journal", db.rows.seelenjournal_clients[2].password)).toBe(true);
  });
  it("invalid plans fail before invoking any guard or connection method", async () => {
    const db = new FakeTiDBConnection(), guard = guardFor(db), plan = prepare(db.snapshot());
    plan.tables.community_users.inventorySha256 = "f".repeat(64);
    await rejected(apply(db, plan, guard));
    expect(guard).not.toHaveBeenCalled(); expect(db.execute).not.toHaveBeenCalled();
    expect(db.rollback).not.toHaveBeenCalled(); expect(db.commit).not.toHaveBeenCalled();
  });
  it("requires both guards for empty inventories, without claiming insertion-gap locks", async () => {
    const db = new FakeTiDBConnection({ community_users: [], seelenjournal_clients: [] }), guard = guardFor(db);
    const result = await apply(db, prepare(db.snapshot()), guard);
    expect(same(result, { migrated: { community_users: 0, seelenjournal_clients: 0 } })).toBe(true);
    expect(guard).toHaveBeenCalledTimes(2);
    expect(db.events.filter(event => event.startsWith("read:")).length).toBe(4);
    expect(db.events.some(event => event.startsWith("update:"))).toBe(false);
    expect(db.commit).toHaveBeenCalledOnce();
  });
});

describe("TiDB shared inventory, password-only CAS and all-original readback", () => {
  it.each(["insert", "delete", "id", "plaintext", "existing-hash"])("detects full pre-update inventory drift in either table: %s", async change => {
    for (const table of TABLES) {
      const input = fixture(), plan = prepare(input), changed = clone(input);
      if (change === "insert") changed[table].push({ id: 99, password: "synthetic-insert" });
      if (change === "delete") changed[table].pop();
      if (change === "id") changed[table][2].id = 98;
      if (change === "plaintext") changed[table][0].password = "synthetic-changed";
      if (change === "existing-hash") changed[table][1].password = wrongHash;
      const db = new FakeTiDBConnection(changed);
      await assertRollback(db, plan);
      expect(db.events.some(event => event.startsWith("update:"))).toBe(false);
    }
  });
  it.each(TABLES)("an update failure rolls back both tables without a partial commit: %s", async table => {
    const db = new FakeTiDBConnection();
    db.onEvent = event => { if (event === `update:${table}`) throw new Error(MARKER); };
    await assertRollback(db, prepare(db.snapshot()));
    if (table === "seelenjournal_clients") expect(db.events.includes("update:community_users")).toBe(true);
  });
  it.each(TABLES)("zero affectedRows fails CAS and rolls back the whole transaction: %s", async table => {
    const db = new FakeTiDBConnection(), execute = db.execute.getMockImplementation()!;
    db.execute.mockImplementation(async (sql, params) => sql.startsWith(`UPDATE ${table}`) ? [{ affectedRows: 0 }, []] : execute(sql, params));
    await assertRollback(db, prepare(db.snapshot()));
  });
  it.each(TABLES)("checks the LAST original plaintext too, rejecting a valid-looking wrong new hash: %s", async table => {
    const db = new FakeTiDBConnection(), plan = prepare(db.snapshot());
    plan.tables[table].rows[2].afterHash = wrongHash;
    await assertRollback(db, plan);
    expect(db.events.filter(event => event.startsWith("update:")).length).toBe(4);
  });
  it.each(["insert", "delete", "id", "existing-hash", "new-hash"])("detects final readback drift and rolls back both tables: %s", async change => {
    for (const table of TABLES) {
      const db = new FakeTiDBConnection(), plan = prepare(db.snapshot()); let reads = 0;
      db.onEvent = event => {
        if (event !== `read:${table}` || ++reads !== 2) return;
        if (change === "insert") db.rows[table].push({ id: 99, password: safeHash });
        if (change === "delete") db.rows[table].pop();
        if (change === "id") db.rows[table][2].id = 98;
        if (change === "existing-hash") db.rows[table][1].password = wrongHash;
        if (change === "new-hash") db.rows[table][0].password = wrongHash;
      };
      await assertRollback(db, plan);
    }
  });
  it.each(TABLES)("final read error rolls back ALL already applied updates: %s", async table => {
    const db = new FakeTiDBConnection(); let reads = 0;
    db.onEvent = event => { if (event === `read:${table}` && ++reads === 2) throw new Error(MARKER); };
    await assertRollback(db, prepare(db.snapshot()));
    expect(db.events.filter(event => event.startsWith("update:")).length).toBe(4);
  });
  it("is idempotent with a fresh plan and rejects a stale plan", async () => {
    const db = new FakeTiDBConnection(), plan = prepare(db.snapshot());
    await apply(db, plan, guardFor(db));
    const migrated = db.snapshot();
    const result = await apply(db, prepare(migrated), guardFor(db));
    expect(same(result, { migrated: { community_users: 0, seelenjournal_clients: 0 } })).toBe(true);
    expect(same(db.snapshot(), migrated)).toBe(true);
    await rejected(apply(db, plan, guardFor(db)));
    expect(db.commit).toHaveBeenCalledTimes(2); expect(db.rollback).toHaveBeenCalledOnce();
    expect(same(db.snapshot(), migrated)).toBe(true);
  });
});

describe("TiDB failure safety and no online wiring", () => {
  it("initial guard and rollback failures remain redacted and do not authorize release", async () => {
    const db = new FakeTiDBConnection(), guard = guardFor(db);
    db.onEvent = event => { if (event === "guard:1" || event === "rollback") throw new Error(MARKER); };
    const error = await rejected(apply(db, prepare(db.snapshot()), guard));
    expect(db.rollback).toHaveBeenCalledOnce(); expect(db.commit).not.toHaveBeenCalled();
    expect(error.message.includes("separat bestätigen")).toBe(true);
  });
  it("final guard and rollback failures never claim confirmed rollback", async () => {
    const db = new FakeTiDBConnection(), guard = guardFor(db);
    db.onEvent = event => { if (event === "guard:2" || event === "rollback") throw new Error(MARKER); };
    const error = await rejected(apply(db, prepare(db.snapshot()), guard));
    expect(db.rollback).toHaveBeenCalledOnce(); expect(db.commit).not.toHaveBeenCalled();
    expect(error.message.includes("Transaktionsstatus und Rollback separat bestätigen")).toBe(true);
  });
  it("commit acknowledgement loss stays uncertain even when a later rollback succeeds", async () => {
    const db = new FakeTiDBConnection(), original = db.snapshot(), commit = db.commit.getMockImplementation()!;
    db.commit.mockImplementation(async () => { await commit(); throw new Error(MARKER); });
    const error = await rejected(apply(db, prepare(original), guardFor(db)));
    expect(db.commit).toHaveBeenCalledOnce(); expect(db.rollback).toHaveBeenCalledOnce();
    expect(same(db.snapshot(), original)).toBe(false); // The fake COMMITTED before the response was lost.
    expect(error.message.includes("separat bestätigen")).toBe(true);
  });
  it("commit plus rollback failure is redacted without success or automatic retry", async () => {
    const db = new FakeTiDBConnection();
    db.onEvent = event => { if (event === "commit" || event === "rollback") throw new Error(MARKER); };
    await rejected(apply(db, prepare(db.snapshot()), guardFor(db)));
    expect(db.commit).toHaveBeenCalledOnce(); expect(db.rollback).toHaveBeenCalledOnce();
  });
  it("has no engine auto-detection, DDL, global SET, LOCK TABLES, retry, env, DB client or apply CLI", async () => {
    const db = new FakeTiDBConnection();
    await apply(db, prepare(db.snapshot()), guardFor(db));
    const sql = db.execute.mock.calls.map(call => call[0]);
    expect(sql.some(statement => /SERIALIZABLE|GLOBAL|LOCK TABLES|CREATE|ALTER|DROP|RETRY|VERSION\(/i.test(statement))).toBe(false);
    expect(sql.filter(statement => statement === "BEGIN PESSIMISTIC").length).toBe(1);
    expect(sql.filter(statement => statement === "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ").length).toBe(1);
    const source = readFileSync(new URL("../scripts/security-combined-password-migration.ts", import.meta.url), "utf8");
    const imports = [...source.matchAll(/^import .* from "([^"]+)";/gm)].map(match => match[1]);
    expect(same(imports, ["node:crypto", "node:fs/promises", "node:path", "node:url", "../server/community-password"])).toBe(true);
    expect(/\b(?:writeFile|appendFile|createWriteStream|connect|createConnection|createPool|fetch|dotenv|process\.env|require)\s*[.(]/.test(source)).toBe(false);
    expect(/\b(?:import|require)\s*\(/.test(source)).toBe(false);
  });
});
