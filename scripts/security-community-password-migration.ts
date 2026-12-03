/**
 * OFFLINE ONLY CLI. Never imports db.ts, loads .env or opens a network connection.
 * Usage (on an access-controlled offline export, NEVER commit that export):
 *   pnpm exec tsx scripts/security-community-password-migration.ts --input /secure/export.json
 *   pnpm exec tsx scripts/security-community-password-migration.ts --input /secure/export.json --plan /secure/password-plan.json
 * Default is a count-only dry run. --plan writes an exclusive mode-0600 sensitive plan.
 * There is intentionally NO --apply CLI. A separately approved operator may use the
 * injected transaction function after backup verification; do NOT run it in this review.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { hashCommunityPassword, isCommunityPasswordHash } from "../server/community-password";

export type PasswordMigrationPlan = {
  version: 1;
  rows: Array<{ id: number; beforeSha256: string; afterHash: string }>;
  total: number;
  alreadyHashed: number;
};
function digest(value: string): string { return createHash("sha256").update(value, "utf8").digest("hex"); }
export function preparePasswordMigration(input: unknown): PasswordMigrationPlan {
  if (!Array.isArray(input)) throw new Error("Ungültiges Exportformat.");
  const plan: PasswordMigrationPlan = { version: 1, rows: [], total: input.length, alreadyHashed: 0 };
  const ids = new Set<number>();
  for (const row of input) {
    if (!row || !Number.isSafeInteger(row.id) || row.id < 1 || ids.has(row.id) || typeof row.password !== "string" || row.password.length < 1 || row.password.length > 255) throw new Error("Ungültiger Kontenexport; keine Teilmigration vorbereiten.");
    ids.add(row.id);
    if (isCommunityPasswordHash(row.password)) { plan.alreadyHashed++; continue; }
    // Unknown hash formats require manual review; do not accidentally double-hash them.
    if (/^(scrypt\$|\$argon2|\$2[aby]\$)/.test(row.password)) throw new Error("Unbekanntes Hashformat; manuelle Prüfung erforderlich.");
    plan.rows.push({ id: row.id, beforeSha256: digest(row.password), afterHash: hashCommunityPassword(row.password) });
  }
  return plan;
}
export interface MigrationConnection {
  beginTransaction(): Promise<unknown>;
  execute(sql: string, params?: unknown[]): Promise<[unknown, unknown]>;
  commit(): Promise<unknown>;
  rollback(): Promise<unknown>;
}
/** Must only be called after separate operator approval. No connection creation exists here. */
export async function applyPreparedPasswordMigration(connection: MigrationConnection, plan: PasswordMigrationPlan): Promise<{ migrated: number }> {
  if (plan.version !== 1 || !Number.isSafeInteger(plan.total) || !Number.isSafeInteger(plan.alreadyHashed) || plan.total !== plan.alreadyHashed + plan.rows.length) throw new Error("Ungültiger Migrationsplan.");
  const ids = new Set<number>();
  for (const row of plan.rows) {
    if (!Number.isSafeInteger(row.id) || row.id < 1 || ids.has(row.id) || !/^[a-f0-9]{64}$/.test(row.beforeSha256) || !isCommunityPasswordHash(row.afterHash)) throw new Error("Ungültiger Migrationsplan.");
    ids.add(row.id);
  }
  await connection.beginTransaction();
  try {
    // InnoDB required: lock the complete unique-id range, validate the complete snapshot,
    // then update. Any concurrent account/password change aborts the entire migration.
    const [raw] = await connection.execute("SELECT id, password FROM community_users ORDER BY id FOR UPDATE");
    if (!Array.isArray(raw) || raw.length !== plan.total) throw new Error("Bestand geändert.");
    const current = new Map<number, string>();
    let alreadyHashed = 0;
    for (const row of raw) {
      if (!row || typeof row.password !== "string" || !Number.isSafeInteger(row.id)) throw new Error("Ungültiger Datenbestand.");
      current.set(row.id, row.password);
      if (isCommunityPasswordHash(row.password)) alreadyHashed++;
    }
    if (alreadyHashed !== plan.alreadyHashed) throw new Error("Bestand geändert.");
    for (const row of plan.rows) {
      const before = current.get(row.id);
      if (before === undefined || !timingSafeEqual(Buffer.from(digest(before)), Buffer.from(row.beforeSha256))) throw new Error("Bestand geändert.");
      const [result] = await connection.execute(
        "UPDATE community_users SET password = ? WHERE id = ? AND BINARY password = BINARY ?",
        [row.afterHash, row.id, before],
      );
      if (!result || (result as { affectedRows?: number }).affectedRows !== 1) throw new Error("Optimistische Bedingung nicht erfüllt.");
    }
    // Release gate: there must be no plaintext or unknown password formats left.
    const [after] = await connection.execute("SELECT password FROM community_users");
    if (!Array.isArray(after) || after.length !== plan.total || after.some(row => !isCommunityPasswordHash(row.password))) throw new Error("Abschlussprüfung fehlgeschlagen.");
    await connection.commit();
    return { migrated: plan.rows.length };
  } catch {
    try { await connection.rollback(); } catch { /* Never surface driver text or query params. */ }
    throw new Error("Passwortmigration abgebrochen; keine Freigabe ohne bestätigten Rollback und erneute Prüfung.");
  }
}
export async function offlineMigrationMain(args = process.argv.slice(2)): Promise<void> {
  if (!args.length || args.includes("--help")) {
    console.log("OFFLINE DRY RUN: --input /secure/export.json [--plan /secure/password-plan.json]. Kein DB-Zugriff; kein --apply.");
    return;
  }
  const options = new Map<string, string>();
  for (let i = 0; i < args.length; i += 2) {
    if (!["--input", "--plan"].includes(args[i]) || !args[i + 1] || options.has(args[i])) throw new Error("Nur --input und optional --plan sind erlaubt.");
    options.set(args[i], args[i + 1]);
  }
  const input = options.get("--input");
  if (!input) throw new Error("Offline-Export erforderlich.");
  const plan = preparePasswordMigration(JSON.parse(await readFile(resolve(input), "utf8")));
  const output = options.get("--plan");
  if (output) await writeFile(resolve(output), JSON.stringify(plan) + "\n", { flag: "wx", mode: 0o600 });
  // Never print identifiers, emails, hashes, passwords, SQL or input/output paths.
  console.log(JSON.stringify({ mode: "offline-dry-run", total: plan.total, alreadyHashed: plan.alreadyHashed, toMigrate: plan.rows.length, planWritten: !!output, databaseTouched: false }));
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  offlineMigrationMain().catch(() => { console.error("Offline-Vorbereitung fehlgeschlagen. Keine Datenbankverbindung wurde geöffnet."); process.exitCode = 1; });
}
