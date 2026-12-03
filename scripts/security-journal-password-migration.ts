/** Offline only: no DB imports, env loading, network or --apply CLI. Same plan shape/optimistic transaction contract as community migration. */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { hashJournalPasswordForMigration, isJournalPasswordHash } from "../server/security-rest-auth";
export type JournalPasswordPlan = { version: 1; table: "seelenjournal_clients"; total: number; alreadyHashed: number; rows: Array<{ id: number; beforeSha256: string; afterHash: string }> };
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
export async function prepareJournalPasswordMigration(input: unknown): Promise<JournalPasswordPlan> {
  if (!Array.isArray(input)) throw new Error("Ungültiger Offlineexport");
  const plan: JournalPasswordPlan = { version: 1, table: "seelenjournal_clients", total: input.length, alreadyHashed: 0, rows: [] };
  const ids = new Set<number>();
  for (const row of input) {
    if (!row || !Number.isSafeInteger(row.id) || row.id <= 0 || ids.has(row.id) || typeof row.password !== "string" || !row.password || row.password.length > 255) throw new Error("Ungültiger Export; keine Teilmigration");
    ids.add(row.id);
    if (isJournalPasswordHash(row.password)) { plan.alreadyHashed++; continue; }
    if (/^(scrypt(?:-v\d+)?\$|\$argon2|\$2[aby]\$)/.test(row.password)) throw new Error("Unbekanntes Hashformat erfordert manuelle Prüfung");
    plan.rows.push({ id: row.id, beforeSha256: digest(row.password), afterHash: await hashJournalPasswordForMigration(row.password) });
  }
  return plan;
}
export interface JournalMigrationConnection { beginTransaction(): Promise<unknown>; execute(sql: string, params?: unknown[]): Promise<[unknown, unknown]>; commit(): Promise<unknown>; rollback(): Promise<unknown> }
/** Only an independently approved release operator may supply a connection, after verified backup. Never invoked by this CLI/app. */
export async function applyPreparedJournalPasswordMigration(connection: JournalMigrationConnection, plan: JournalPasswordPlan) {
  if (plan.version !== 1 || plan.table !== "seelenjournal_clients" || !Number.isSafeInteger(plan.total) || !Number.isSafeInteger(plan.alreadyHashed) || plan.total !== plan.alreadyHashed + plan.rows.length) throw new Error("Ungültiger Migrationsplan");
  const ids = new Set<number>();
  for (const row of plan.rows) {
    if (!Number.isSafeInteger(row.id) || row.id <= 0 || ids.has(row.id) || !/^[a-f0-9]{64}$/.test(row.beforeSha256) || !isJournalPasswordHash(row.afterHash)) throw new Error("Ungültiger Migrationsplan");
    ids.add(row.id);
  }
  await connection.beginTransaction();
  try {
    const [rows] = await connection.execute("SELECT id, password FROM seelenjournal_clients ORDER BY id FOR UPDATE");
    if (!Array.isArray(rows) || rows.length !== plan.total || rows.filter(row => isJournalPasswordHash(row.password)).length !== plan.alreadyHashed) throw new Error("Bestand geändert");
    for (const change of plan.rows) {
      const current = rows.find(row => row.id === change.id);
      if (!current || typeof current.password !== "string" || digest(current.password) !== change.beforeSha256) throw new Error("Bestand geändert");
      const [result] = await connection.execute("UPDATE seelenjournal_clients SET password = ? WHERE id = ? AND BINARY password = BINARY ?", [change.afterHash, change.id, current.password]);
      if ((result as any)?.affectedRows !== 1) throw new Error("Bestand geändert");
    }
    const [after] = await connection.execute("SELECT password FROM seelenjournal_clients");
    if (!Array.isArray(after) || after.length !== plan.total || after.some(row => !isJournalPasswordHash(row.password))) throw new Error("Releasegate fehlgeschlagen");
    await connection.commit(); return { migrated: plan.rows.length };
  } catch { await connection.rollback(); throw new Error("Migration abgebrochen; Rollback und Freigabe separat prüfen"); }
}
export async function journalMigrationMain(args = process.argv.slice(2)) {
  if (!args.length || args.includes("--help")) { console.log("OFFLINE DRY RUN: --input export.json [--plan plan.json]; kein DB-Zugriff, kein --apply"); return; }
  const options = new Map<string, string>();
  for (let i = 0; i < args.length; i += 2) { if (!["--input", "--plan"].includes(args[i]) || !args[i + 1] || options.has(args[i])) throw new Error("Ungültige Argumente"); options.set(args[i], args[i + 1]); }
  if (!options.has("--input")) throw new Error("Offlineexport erforderlich");
  const plan = await prepareJournalPasswordMigration(JSON.parse(await readFile(resolve(options.get("--input")!), "utf8")));
  if (options.has("--plan")) await writeFile(resolve(options.get("--plan")!), JSON.stringify(plan) + "\n", { flag: "wx", mode: 0o600 });
  console.log(JSON.stringify({ mode: "offline-dry-run", total: plan.total, alreadyHashed: plan.alreadyHashed, toMigrate: plan.rows.length, databaseTouched: false }));
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) journalMigrationMain().catch(() => { console.error("Offlinevorbereitung fehlgeschlagen; kein DB-Zugriff"); process.exitCode = 1; });
