/**
 * No DB client, environment loader, connection creation or network access.
 * The CLI reads ONLY a supplied offline JSON export and prints counts; no apply/plan file.
 * applyPreparedCombinedPasswordMigration is an injection boundary for a separately
 * approved operator, NOT an app/CLI entry point. Requires one dedicated, idle,
 * transactional MySQL/InnoDB connection with verified SERIALIZABLE next-key locks.
 * The separately named TiDB export requires externally verified exclusive write
 * quiescence throughout maintenance; its row locks do NOT provide gap locks.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { hashCommunityPassword, isCommunityPasswordHash, verifyCommunityPassword } from "../server/community-password";

// security-rest-auth uses these exact same hash/verify functions for Journal too.
const TABLES = ["community_users", "seelenjournal_clients"] as const;
type Table = typeof TABLES[number];
type SnapshotRow = { id: number; password: string };
type PlannedRow = { id: number; beforeSha256: string; afterHash?: string };
type TablePlan = { total: number; alreadyHashed: number; inventorySha256: string; rows: PlannedRow[] };
export type CombinedPasswordMigrationPlan = { version: 1; tables: Record<Table, TablePlan> };
export interface CombinedMigrationConnection {
  beginTransaction(): Promise<unknown>;
  execute(sql: string, params?: unknown[]): Promise<[unknown, unknown]>;
  commit(): Promise<unknown>;
  rollback(): Promise<unknown>;
}
export type TiDBMaintenanceMigrationConnection = Pick<CombinedMigrationConnection, "execute" | "commit" | "rollback">;
type TransactionProtocol = {
  start(markTransactionAttempted: () => void): Promise<void>;
  assertBeforeCommit(): Promise<void>;
};
const PLAN_ERROR = "Ungültiger kombinierter Migrationsplan oder Offlineexport; keine Teilfreigabe.";
const APPLY_ERROR = "Kombinierte Passwortmigration abgebrochen; Transaktionsstatus und Rollback separat bestätigen. Keine Releasefreigabe.";
const CLI_ERROR = "Offlineprüfung fehlgeschlagen; kein Datenbankzugriff durch dieses Werkzeug.";
const sha256 = (value: string) => createHash("sha256").update(value, "utf8").digest("hex");
const isDigest = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const sameDigest = (a: string, b: string) => timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
const inventory = (rows: Pick<PlannedRow, "id" | "beforeSha256">[]) => sha256(JSON.stringify(rows.map(row => [row.id, row.beforeSha256])));
function record(value: unknown): value is Record<string, unknown> { return !!value && typeof value === "object" && !Array.isArray(value); }
function validId(value: unknown): value is number { return typeof value === "number" && Number.isSafeInteger(value) && value > 0; }
function unknownHash(value: string): boolean {
  // Ambiguous encodings fail closed rather than being silently double-hashed.
  return /^(?:\$|\{|scrypt(?:[-$:]|$)|argon2|bcrypt|pbkdf2|sha(?:1|224|256|384|512)(?:[$:]|$)|md5(?:[$:]|$))/i.test(value)
    || /^(?:[a-f0-9]{32}|[a-f0-9]{40}|[a-f0-9]{64}|[a-f0-9]{96}|[a-f0-9]{128})$/i.test(value);
}
function snapshot(input: unknown): SnapshotRow[] {
  if (!Array.isArray(input)) throw new Error(PLAN_ERROR);
  const ids = new Set<number>();
  const rows = input.map((row: unknown) => {
    if (!record(row) || !validId(row.id) || ids.has(row.id) || typeof row.password !== "string" || !row.password.length || row.password.length > 255) throw new Error(PLAN_ERROR);
    ids.add(row.id);
    if (!isCommunityPasswordHash(row.password) && unknownHash(row.password)) throw new Error(PLAN_ERROR);
    // Never retain unrelated export fields or put plaintext in the returned plan.
    return { id: row.id, password: row.password };
  });
  return rows.sort((a, b) => a.id - b.id);
}
/** Input: { community_users: [{id,password,...}], seelenjournal_clients: [...] }.
 * Sensitive fingerprints/hashes stay in memory; never persist or log this plan.
 */
export function prepareCombinedPasswordMigration(input: unknown): CombinedPasswordMigrationPlan {
  try {
    if (!record(input)) throw new Error(PLAN_ERROR);
    // Validate BOTH complete exports before hashing either one.
    const source = TABLES.map(table => snapshot(input[table]));
    const tables = {} as Record<Table, TablePlan>;
    TABLES.forEach((table, index) => {
      let alreadyHashed = 0;
      const rows = source[index].map(({ id, password }): PlannedRow => {
        const beforeSha256 = sha256(password);
        if (isCommunityPasswordHash(password)) { alreadyHashed++; return { id, beforeSha256 }; }
        return { id, beforeSha256, afterHash: hashCommunityPassword(password) };
      });
      tables[table] = { total: rows.length, alreadyHashed, inventorySha256: inventory(rows), rows };
    });
    return { version: 1, tables };
  } catch { throw new Error(PLAN_ERROR); }
}
function validatedPlan(input: CombinedPasswordMigrationPlan): CombinedPasswordMigrationPlan {
  // Synchronous deep copy before any await: caller mutation cannot change the transaction plan.
  if (!record(input) || input.version !== 1 || !record(input.tables)) throw new Error(PLAN_ERROR);
  const tables = {} as Record<Table, TablePlan>;
  for (const table of TABLES) {
    const plan = input.tables[table];
    if (!record(plan) || !Number.isSafeInteger(plan.total) || plan.total < 0 || !Number.isSafeInteger(plan.alreadyHashed) || plan.alreadyHashed < 0 || !Array.isArray(plan.rows) || plan.total !== plan.rows.length || !isDigest(plan.inventorySha256)) throw new Error(PLAN_ERROR);
    let previousId = 0;
    let alreadyHashed = 0;
    const rows = plan.rows.map((row: unknown): PlannedRow => {
      if (!record(row) || !validId(row.id) || row.id <= previousId || !isDigest(row.beforeSha256) || (row.afterHash !== undefined && !isCommunityPasswordHash(row.afterHash))) throw new Error(PLAN_ERROR);
      previousId = row.id;
      if (row.afterHash === undefined) alreadyHashed++;
      return { id: row.id, beforeSha256: row.beforeSha256, ...(row.afterHash === undefined ? {} : { afterHash: row.afterHash as string }) };
    });
    if (alreadyHashed !== plan.alreadyHashed || !sameDigest(inventory(rows), plan.inventorySha256)) throw new Error(PLAN_ERROR);
    tables[table] = { total: plan.total, alreadyHashed, inventorySha256: plan.inventorySha256, rows };
  }
  return { version: 1, tables };
}
function assertBefore(rows: SnapshotRow[], plan: TablePlan): void {
  const fingerprints = rows.map(({ id, password }) => ({ id, beforeSha256: sha256(password) }));
  if (rows.length !== plan.total || !sameDigest(inventory(fingerprints), plan.inventorySha256)) throw new Error(PLAN_ERROR);
  rows.forEach((row, index) => {
    const expected = plan.rows[index];
    if (row.id !== expected.id || !sameDigest(fingerprints[index].beforeSha256, expected.beforeSha256) || isCommunityPasswordHash(row.password) !== (expected.afterHash === undefined)) throw new Error(PLAN_ERROR);
  });
}
/** One transaction across BOTH tables. Never pass a shared/pool connection or nest transactions.
 * SERIALIZABLE + full primary-index locking scans must block inserts/deletes/password
 * changes, including empty tables. No LOCK TABLES/DDL (which could implicitly commit).
 * If the engine cannot provide this contract, do NOT invoke; isolation failure aborts.
 */
export async function applyPreparedCombinedPasswordMigration(connection: CombinedMigrationConnection, input: CombinedPasswordMigrationPlan): Promise<{ migrated: Record<Table, number> }> {
  return applyPreparedMigrationTransaction(connection, input, {
    async start(markTransactionAttempted) {
      // Next transaction only; do not silently inherit READ COMMITTED (phantom risk).
      await connection.execute("SET TRANSACTION ISOLATION LEVEL SERIALIZABLE");
      markTransactionAttempted();
      await connection.beginTransaction();
    },
    async assertBeforeCommit() {},
  });
}
/** Explicit TiDB MAINTENANCE-ONLY alternative, never a MySQL isolation fallback.
 * Inject one dedicated, idle connection; do not share it or nest transactions.
 * ALL other DB writers must be independently disabled and drained BEFORE invoking
 * this function and remain disabled until outcome reconciliation is complete.
 * The mandatory callback must assert that external condition twice, returning void
 * on confirmed success or throwing on uncertainty. It is an OPERATOR CONTRACT,
 * NOT a server-side lock proof. TiDB FOR UPDATE does not block gap/range inserts,
 * including inserts into empty tables. No verified maintenance => NO authorization.
 */
export async function applyPreparedTiDBMaintenancePasswordMigration(
  connection: TiDBMaintenanceMigrationConnection,
  input: CombinedPasswordMigrationPlan,
  assertExclusiveWriteQuiescence: () => Promise<void>,
): Promise<{ migrated: Record<Table, number> }> {
  const assertQuiescence = async () => {
    if (typeof assertExclusiveWriteQuiescence !== "function" || await assertExclusiveWriteQuiescence() !== undefined) throw new Error(APPLY_ERROR);
  };
  return applyPreparedMigrationTransaction(connection, input, {
    async start(markTransactionAttempted) {
      // Even the initial guard failure requires a best-effort rollback. The
      // connection MUST be dedicated and idle; never use this to stop other work.
      markTransactionAttempted();
      await assertQuiescence();
      await connection.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
      await connection.execute("BEGIN PESSIMISTIC");
    },
    assertBeforeCommit: assertQuiescence,
  });
}
/** Shared inventory/CAS/readback implementation; engine contracts stay in the
 * two explicit wrappers above. No engine detection, retry, or isolation fallback.
 */
async function applyPreparedMigrationTransaction(
  connection: TiDBMaintenanceMigrationConnection,
  input: CombinedPasswordMigrationPlan,
  protocol: TransactionProtocol,
): Promise<{ migrated: Record<Table, number> }> {
  let plan: CombinedPasswordMigrationPlan;
  try { plan = validatedPlan(input); } catch { throw new Error(PLAN_ERROR); }
  const before = new Map<Table, SnapshotRow[]>();
  const after = new Map<Table, SnapshotRow[]>();
  let transactionAttempted = false;
  try {
    await protocol.start(() => { transactionAttempted = true; });
    for (const table of TABLES) {
      const [raw] = await connection.execute(`SELECT id, password FROM ${table} FORCE INDEX (PRIMARY) ORDER BY id FOR UPDATE`);
      before.set(table, snapshot(raw));
    }
    // Scan BOTH inventories before validation/updates. Only the MySQL wrapper
    // requires range locks; TiDB relies on externally maintained write quiescence.
    for (const table of TABLES) assertBefore(before.get(table)!, plan.tables[table]);
    for (const table of TABLES) {
      const originals = before.get(table)!;
      for (let index = 0; index < originals.length; index++) {
        const change = plan.tables[table].rows[index];
        if (change.afterHash === undefined) continue;
        const original = originals[index];
        const [result] = await connection.execute(
          `UPDATE ${table} SET password = ? WHERE id = ? AND BINARY password = BINARY ?`,
          [change.afterHash, original.id, original.password],
        );
        if (!record(result) || result.affectedRows !== 1) throw new Error(PLAN_ERROR);
      }
    }
    // Read BACK from the connection after BOTH update sets, not just from the plan.
    for (const table of TABLES) {
      const [raw] = await connection.execute(`SELECT id, password FROM ${table} FORCE INDEX (PRIMARY) ORDER BY id FOR UPDATE`);
      after.set(table, snapshot(raw));
    }
    for (const table of TABLES) {
      const originals = before.get(table)!;
      const finalRows = after.get(table)!;
      if (finalRows.length !== originals.length) throw new Error(PLAN_ERROR);
      for (let index = 0; index < originals.length; index++) {
        const original = originals[index], final = finalRows[index], change = plan.tables[table].rows[index];
        if (final.id !== original.id || !isCommunityPasswordHash(final.password) || final.password !== (change.afterHash ?? original.password)) throw new Error(PLAN_ERROR);
        // Existing safe hashes are byte-for-byte retained. Every original PLAINTEXT
        // password (including short/Unicode passwords) must still authenticate.
        if (change.afterHash !== undefined && !await verifyCommunityPassword(original.password, final.password)) throw new Error(PLAN_ERROR);
      }
    }
    await protocol.assertBeforeCommit();
    await connection.commit();
    return { migrated: {
      community_users: plan.tables.community_users.total - plan.tables.community_users.alreadyHashed,
      seelenjournal_clients: plan.tables.seelenjournal_clients.total - plan.tables.seelenjournal_clients.alreadyHashed,
    } };
  } catch {
    // Even begin/commit failures may have uncertain state. Never expose driver text,
    // params, cause, rows, identifiers, credentials, fingerprints or paths.
    if (transactionAttempted) { try { await connection.rollback(); } catch { /* Status requires independent operator confirmation. */ } }
    throw new Error(APPLY_ERROR);
  } finally {
    for (const rows of [...before.values(), ...after.values()]) rows.length = 0;
    before.clear(); after.clear(); // JS strings cannot be securely zeroized; see doc.
  }
}
/** Count-only, read-only offline CLI. No --apply, --plan, output path or file writes. */
export async function combinedPasswordMigrationMain(args = process.argv.slice(2)): Promise<void> {
  if (!args.length || (args.length === 1 && args[0] === "--help")) {
    console.log("OFFLINE COUNT-ONLY DRY RUN: --input export.json. Kein DB-Zugriff; keine Datei-Ausgabe oder Liveausführung.");
    return;
  }
  try {
    if (args.length !== 2 || args[0] !== "--input" || !args[1] || args[1].startsWith("--")) throw new Error(CLI_ERROR);
    const plan = prepareCombinedPasswordMigration(JSON.parse(await readFile(resolve(args[1]), "utf8")));
    const counts = (table: Table) => ({ total: plan.tables[table].total, alreadyHashed: plan.tables[table].alreadyHashed, toMigrate: plan.tables[table].total - plan.tables[table].alreadyHashed });
    console.log(JSON.stringify({ mode: "offline-count-only-dry-run", community_users: counts("community_users"), seelenjournal_clients: counts("seelenjournal_clients"), databaseTouched: false, filesWritten: false }));
  } catch { throw new Error(CLI_ERROR); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  combinedPasswordMigrationMain().catch(() => { console.error(CLI_ERROR); process.exitCode = 1; });
}
