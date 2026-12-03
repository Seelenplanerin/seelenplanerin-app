#!/usr/bin/env node
/** Explicit read-only diagnosis, separate from the application. No migration, DDL or user login. */
import mysql from 'mysql2/promise';
import { drizzle } from 'drizzle-orm/mysql2';
import { writeFile } from 'node:fs/promises';
import { getTableName } from 'drizzle-orm';
import { meditations, communityUsers, academyWaitlist, pushMessages, seelenjournalClients, seelenjournalEntries, seelenjournalMessages, seelenjournalAttachments } from '../drizzle/schema';
import { databaseErrorSummary, requireMysqlDatabaseUrl } from '../server/database-errors';
async function main() {
  const result: any = { checkedAt: new Date().toISOString(), target: 'existing-sandbox-candidate-not-active-Render-confirmed', sslCertificateVerification: true, tables: [] };
  let pool: mysql.Pool | undefined;
  try {
    pool = mysql.createPool({ uri: requireMysqlDatabaseUrl(process.env.DATABASE_URL), ssl: { rejectUnauthorized: true }, waitForConnections: true, connectionLimit: 1, queueLimit: 1, connectTimeout: 15000, enableKeepAlive: true, keepAliveInitialDelay: 10000 });
    const db = drizzle(pool);
    for (const table of [meditations, communityUsers, academyWaitlist, pushMessages, seelenjournalClients, seelenjournalEntries, seelenjournalMessages, seelenjournalAttachments]) {
      const name = getTableName(table);
      try {
        // Exact ORM column selection, but LIMIT 0 retrieves no customer row.
        await db.select().from(table).limit(0);
        result.tables.push({ name, expectedColumnsReadable: true });
      } catch (err) { result.tables.push({ name, expectedColumnsReadable: false, error: databaseErrorSummary(err) }); }
    }
    result.allExpectedColumnsReadable = result.tables.every((t: any) => t.expectedColumnsReadable);
  } catch (err) { result.connectionError = databaseErrorSummary(err); process.exitCode = 1; }
  finally { if (pool) await pool.end(); }
  await writeFile('/home/ubuntu/security-review-20261201/candidate-database-check.json', JSON.stringify(result, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify(result, null, 2));
}
void main().catch(error => { console.error('Lesende Diagnose fehlgeschlagen', databaseErrorSummary(error)); process.exitCode = 1; });
