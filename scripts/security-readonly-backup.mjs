#!/usr/bin/env node
/** Read-only logical MySQL backup. Never imports the application or starts its pool/migrations.
 * Credentials are read from environment/private files and never logged. No plaintext dump is written.
 * A candidate sandbox target is NOT proof of the currently configured Render target.
 */
import mysql from 'mysql2/promise';
import { randomBytes, createCipheriv, createDecipheriv, createHash } from 'node:crypto';
import { mkdir, writeFile, readFile, chmod } from 'node:fs/promises';
import { gzipSync, gunzipSync } from 'node:zlib';
import path from 'node:path';
async function main() {
const root = '/home/ubuntu/security-review-20261201';
const outDir = path.join(root, 'private-backups');
const keyDir = '/home/ubuntu/.seelenplanerin-backup-keys';
const targetFile = process.env.BACKUP_PRIVATE_CONFIG;
const privateConfig = targetFile ? JSON.parse(await readFile(targetFile, 'utf8')) : null;
const dbUrl = privateConfig?.DATABASE_URL || process.env.DATABASE_URL;
if (!dbUrl) throw new Error('Keine Datenbankkonfiguration vorhanden.');
const u = new URL(dbUrl);
if (u.protocol !== 'mysql:') throw new Error('Nur explizite MySQL-Ziele erlaubt.');
const now = new Date().toISOString();
const id = now.replace(/[:.]/g, '-');
const targetFingerprint = createHash('sha256').update(`${u.hostname}:${u.port || 3306}${u.pathname}`).digest('hex');
// Confirm the logical target without writing a plaintext configuration file.
// A working existing credential may be used for the same target; it is NOT installed in Render.
let renderProof = null;
if (process.env.BACKUP_ACTIVE_CONFIG_ENCRYPTED || process.env.BACKUP_ACTIVE_CONFIG_KEY) {
  if (!process.env.BACKUP_ACTIVE_CONFIG_ENCRYPTED || !process.env.BACKUP_ACTIVE_CONFIG_KEY) throw new Error('Unvollständiger aktiver Zielnachweis.');
  const encryptedConfig = await readFile(process.env.BACKUP_ACTIVE_CONFIG_ENCRYPTED);
  const configKey = await readFile(process.env.BACKUP_ACTIVE_CONFIG_KEY);
  if (!encryptedConfig.subarray(0, 7).equals(Buffer.from('SPENV1\n')) || configKey.length !== 32) throw new Error('Ungültiger aktiver Zielnachweis.');
  const configDecipher = createDecipheriv('aes-256-gcm', configKey, encryptedConfig.subarray(7, 19));
  configDecipher.setAuthTag(encryptedConfig.subarray(-16));
  const config = JSON.parse(Buffer.concat([configDecipher.update(encryptedConfig.subarray(19, -16)), configDecipher.final()]).toString('utf8'));
  if (config.serviceId !== 'srv-d6gr0f0gjchc73cbpdg0' || config.workspaceId !== 'tea-d6gqr9k50q8c73a8o5o0' || !config.env?.DATABASE_URL) throw new Error('Aktiver Dienstnachweis fehlt.');
  const active = new URL(config.env.DATABASE_URL);
  if (active.protocol !== 'mysql:' || active.hostname !== u.hostname || (active.port || '3306') !== (u.port || '3306') || active.pathname !== u.pathname) throw new Error('Aktives Datenbankziel stimmt nicht überein.');
  renderProof = { serviceId: config.serviceId, workspaceId: config.workspaceId, readAt: config.createdAt, encryptedConfigSha256: createHash('sha256').update(encryptedConfig).digest('hex'), existingCredentialDiffers: config.env.DATABASE_URL !== dbUrl };
}
await mkdir(outDir, { recursive: true, mode: 0o700 });
await mkdir(keyDir, { recursive: true, mode: 0o700 });
await chmod(outDir, 0o700); await chmod(keyDir, 0o700);
const conn = await mysql.createConnection({ uri: dbUrl, ssl: { rejectUnauthorized: true }, connectTimeout: 15000, dateStrings: true, supportBigNumbers: true, bigNumberStrings: true, multipleStatements: false });
try {
  await conn.query('SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ');
  // TiDB: READ ONLY is compatibility syntax, not an enforcement mechanism.
  // This program deliberately contains no DML/DDL or commit operation.
  await conn.query('START TRANSACTION WITH CONSISTENT SNAPSHOT');
  const [[identity]] = await conn.query('SELECT DATABASE() AS databaseName, VERSION() AS version');
  if (identity.databaseName !== decodeURIComponent(u.pathname.substring(1))) throw new Error('Ausgewähltes Datenbankziel stimmt nicht überein.');
  const [tableRows] = await conn.query('SHOW FULL TABLES');
  const data = { format: 'seelenplanerin-logical-mysql-backup-v1', createdAt: now, targetFingerprint, identity, tables: [] };
  const counts = {};
  const escapeIdentifier = v => '`' + v.replaceAll('`', '``') + '`';
  for (const row of tableRows) {
    const [name, type] = Object.values(row);
    const [ddl] = await conn.query('SHOW CREATE TABLE ' + escapeIdentifier(name));
    const [columns] = await conn.query('SHOW FULL COLUMNS FROM ' + escapeIdentifier(name));
    const [rows] = await conn.query('SELECT * FROM ' + escapeIdentifier(name));
    const [count] = await conn.query('SELECT COUNT(*) AS n FROM ' + escapeIdentifier(name));
    if (Number(count[0].n) !== rows.length) throw new Error('Zeilenzählung nicht konsistent.');
    data.tables.push({ name, type, ddl: Object.values(ddl)[1], columns, rows });
    counts[name] = rows.length;
    console.log('Lesend gesichert:', name, rows.length, 'Zeilen');
  }
  // No commit: read-only snapshot ends with rollback. No rows or schema changed.
  await conn.rollback();
  const raw = Buffer.from(JSON.stringify(data));
  const compressed = gzipSync(raw);
  const key = randomBytes(32), iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([Buffer.from('SPDB1\n'), iv, cipher.update(compressed), cipher.final(), cipher.getAuthTag()]);
  const file = path.join(outDir, `database-${id}.json.gz.aes256gcm`);
  const keyFile = path.join(keyDir, `database-${id}.key`);
  await writeFile(keyFile, key, { mode: 0o600, flag: 'wx' });
  await writeFile(file, encrypted, { mode: 0o600, flag: 'wx' });
  // Verify bytes FROM DISK using the independent saved key, authenticate, decompress and parse.
  const saved = await readFile(file), savedKey = await readFile(keyFile);
  const decipher = createDecipheriv('aes-256-gcm', savedKey, saved.subarray(6, 18));
  decipher.setAuthTag(saved.subarray(-16));
  const restored = gunzipSync(Buffer.concat([decipher.update(saved.subarray(18, -16)), decipher.final()]));
  if (!restored.equals(raw)) throw new Error('Sicherungsprüfung fehlgeschlagen.');
  const parsed = JSON.parse(restored.toString('utf8'));
  if (parsed.tables.some(t => t.rows.length !== counts[t.name])) throw new Error('Wiederlesezählung fehlgeschlagen.');
  const manifest = {
    createdAt: now, file: path.basename(file), targetFingerprint,
    targetSource: renderProof ? 'confirmed-active-render-logical-target-through-existing-read-credential' : privateConfig ? 'private-render-read-configuration' : 'existing-sandbox-DATABASE_URL-CANDIDATE-NOT-RENDER-CONFIRMED',
    renderConfigurationConfirmed: !!renderProof || !!privateConfig,
    renderProof,
    encryptedBytes: saved.length, plainBytes: raw.length,
    sha256: createHash('sha256').update(saved).digest('hex'),
    plainSha256: createHash('sha256').update(raw).digest('hex'),
    tables: counts, readOnlyTransaction: true, fullDecryptAndParseVerified: true,
    readOnlyEnforcement: 'script-only SELECT/SHOW plus snapshot/session-control; TiDB READ ONLY is not enforced by the server',
    caveats: ['Logical schema-and-row backup; not a provider point-in-time snapshot.', 'No live application reconnection, configuration edit, migration, user login or message performed.', renderProof ? 'Active logical target matched exactly against the independently read encrypted Render configuration; backup uses the existing working credential, not the rejected Render credential.' : 'Candidate backup is not an authoritative Render backup until active target identity is independently confirmed.', 'Key held separately in a private directory; sandbox storage is not an independent durable offsite backup.'],
  };
  await writeFile(path.join(outDir, `manifest-${id}.json`), JSON.stringify(manifest, null, 2) + '\n', { mode: 0o600 });
  console.log('Sicherung vollständig entschlüsselt und geprüft. Tabellen:', parsed.tables.length);
  console.log('Zielzuordnung:', manifest.targetSource);
  console.log('Manifest:', path.join(outDir, `manifest-${id}.json`));
} catch (err) {
  try { await conn.rollback(); } catch {}
  console.error('Lesende Sicherung fehlgeschlagen:', { code: typeof err?.code === 'string' && /^[A-Z0-9_]{1,64}$/.test(err.code) ? err.code : 'BACKUP_CHECK_FAILED', errno: Number.isInteger(err?.errno) ? err.errno : undefined });
  process.exitCode = 1;
} finally { await conn.end(); }
}
main().catch(err => {
  const code = typeof err?.code === 'string' && /^[A-Z0-9_]{1,64}$/.test(err.code) ? err.code : 'BACKUP_SETUP_FAILED';
  console.error('Lesende Sicherung konnte nicht abgeschlossen werden:', { code });
  process.exitCode = 1;
});
