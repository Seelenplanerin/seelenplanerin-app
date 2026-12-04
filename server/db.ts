import { eq, desc, and, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import { InsertUser, users, meditations, InsertMeditation, communityUsers, InsertCommunityUser, pushTokens, pushMessages, InsertPushToken, InsertPushMessage, communityQuestions, InsertCommunityQuestion, webPushSubscriptions } from "../drizzle/schema";
import { ENV } from "./_core/env";
import { hashCommunityPassword, isCommunityPasswordHash } from "./community-password";
import { canReplayDatabaseRead, databaseErrorSummary, isRetryableDatabaseConnectionError, logSafeDatabaseFailure, requireMysqlDatabaseUrl } from "./database-errors";

let _db: any = null;
let _pool: mysql.Pool | null = null;

function getPool(): mysql.Pool {
  if (_pool) return _pool;
  const dbUrl = requireMysqlDatabaseUrl(process.env.DATABASE_URL);
  const pool = mysql.createPool({
    uri: dbUrl,
    waitForConnections: true,
    connectionLimit: 3,
    queueLimit: 10,
    connectTimeout: 15000,
    ssl: { rejectUnauthorized: true },
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000,
  });
  _pool = pool;
  (pool as unknown as import("node:events").EventEmitter).on("error", (err: unknown) => {
    logSafeDatabaseFailure("Poolfehler", err);
    // An old pool's late event must not discard its replacement.
    if (_pool === pool && isRetryableDatabaseConnectionError(err)) resetDb();
  });
  return _pool;
}

function getDbSync() {
  if (!_db) {
    _db = drizzle(getPool());
  }
  return _db!;
}

// Keep the async version for backward compatibility but use the sync pattern
export async function getDb() {
  try {
    return getDbSync();
  } catch (e) {
    logSafeDatabaseFailure("Konfiguration nicht verfügbar", e);
    return null;
  }
}

export function resetDb() {
  const previousPool = _pool;
  _db = null;
  _pool = null;
  if (previousPool) {
    try { void Promise.resolve(previousPool.end()).catch(() => { /* Connection already closed. */ }); }
    catch { /* An already failed driver may throw synchronously. */ }
  }
  console.log("[Database] Connection reset");
}

// Wrapper to retry DB operations on connection failure
async function withRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      const summary = databaseErrorSummary(err);
      if (summary.retryableConnection) resetDb();
      // Never replay INSERT/UPDATE/DELETE when the server may already have applied them.
      if (summary.retryableConnection && canReplayDatabaseRead(err) && attempt < retries) {
        console.error("[Database] Verbindungsabbruch; kontrollierter neuer Versuch", { attempt, ...summary });
        await new Promise(r => setTimeout(r, 1000));
        continue;
      }
      // In particular, "Failed query" alone is NOT evidence of a connection failure.
      logSafeDatabaseFailure("Abfrage fehlgeschlagen", err);
      throw err;
    }
  }
  throw new Error("withRetry: should not reach here");
}

export function getSslConfig(dbUrl: string): any {
  return { rejectUnauthorized: true };
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }

  return withRetry(async () => {
    const db = getDbSync();
    try {
      const values: InsertUser = {
        openId: user.openId,
        email: user.email ?? null,
        name: user.name ?? null,
  
      };
      await db.insert(users).values(values).onDuplicateKeyUpdate({
        set: {
          email: sql`VALUES(email)`,
          name: sql`VALUES(name)`,
        },
      });
    } catch (error) {
      console.error("[Database] Failed to upsert user:", error);
    }
  });
}

export async function getUserByOpenId(openId: string) {
  return withRetry(async () => {
    const db = getDbSync();
    const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
    return result.length > 0 ? result[0] : undefined;
  });
}

// ── Meditations ──

export async function getActiveMeditations() {
  return withRetry(async () => {
    const db = getDbSync();
    return db.select().from(meditations).where(eq(meditations.isActive, 1)).orderBy(desc(meditations.createdAt));
  });
}

export async function updateMeditation(id: number, data: Partial<{ title: string; description: string; emoji: string; isPremium: number; isActive: number }>) {
  return withRetry(async () => {
    const db = getDbSync();
    await db.update(meditations).set(data).where(eq(meditations.id, id));
  });
}

export async function getAllMeditations() {
  return withRetry(async () => {
    const db = getDbSync();
    return db.select().from(meditations).orderBy(desc(meditations.createdAt));
  });
}

export async function createMeditation(data: InsertMeditation) {
  return withRetry(async () => {
    const db = getDbSync();
    const result = await db.insert(meditations).values(data);
    return Number(result[0].insertId);
  });
}

export async function deleteMeditation(id: number) {
  return withRetry(async () => {
    const db = getDbSync();
    await db.delete(meditations).where(eq(meditations.id, id));
  });
}

// ── Community Users ──

const communityUserProfileColumns = {
  id: communityUsers.id, email: communityUsers.email, name: communityUsers.name,
  mustChangePassword: communityUsers.mustChangePassword, isActive: communityUsers.isActive,
  emailConsent: communityUsers.emailConsent, emailConsentDate: communityUsers.emailConsentDate,
  createdAt: communityUsers.createdAt,
};
async function accountOperation<T>(operation: () => Promise<T>): Promise<T> {
  try { return await withRetry(operation); }
  catch { throw new Error("Kontodaten können derzeit nicht sicher verarbeitet werden."); }
}
export async function getAllCommunityUsers() {
  return accountOperation(async () => {
    const db = getDbSync();
    return db.select(communityUserProfileColumns).from(communityUsers).orderBy(desc(communityUsers.createdAt));
  });
}

export async function getCommunityUserByEmail(email: string) {
  return accountOperation(async () => {
    const db = getDbSync();
    const result = await db.select().from(communityUsers).where(eq(communityUsers.email, email.toLowerCase())).limit(1);
    return result.length > 0 ? result[0] : undefined;
  });
}

export async function createCommunityUser(data: { email: string; password: string; name: string; mustChangePassword?: number }) {
  const password = isCommunityPasswordHash(data.password) ? data.password : await hashCommunityPassword(data.password);
  return accountOperation(async () => {
    const db = getDbSync();
    const result = await db.insert(communityUsers).values({
      email: data.email.trim().toLowerCase(),
      password,
      name: data.name,
      mustChangePassword: data.mustChangePassword || 0,
    });
    return Number(result[0].insertId);
  });
}

export async function updateCommunityUser(email: string, data: Partial<{ password: string; name: string; mustChangePassword: number; isActive: number }>) {
  // Explicit write allowlist also protects callers that bypass the router's Zod input.
  const update: typeof data = {};
  if (data.password !== undefined) update.password = isCommunityPasswordHash(data.password) ? data.password : await hashCommunityPassword(data.password);
  if (data.name !== undefined) update.name = data.name;
  if (data.mustChangePassword !== undefined) update.mustChangePassword = data.mustChangePassword;
  if (data.isActive !== undefined) update.isActive = data.isActive;
  if (!Object.keys(update).length) return;
  return accountOperation(async () => {
    const db = getDbSync();
    await db.update(communityUsers).set(update).where(eq(communityUsers.email, email.toLowerCase()));
  });
}

export async function deleteCommunityUser(email: string) {
  return accountOperation(async () => {
    const db = getDbSync();
    await db.delete(communityUsers).where(eq(communityUsers.email, email.toLowerCase()));
  });
}

export async function updateCommunityUserEmailConsent(email: string, consent: boolean) {
  return setCommunityEmailConsent(email, consent ? 1 : 0);
}

export async function setCommunityEmailConsent(email: string, consent: number) {
  return accountOperation(async () => {
    const db = getDbSync();
    await db.update(communityUsers).set({
      emailConsent: consent,
      emailConsentDate: consent === 1 ? new Date().toISOString() : null,
    }).where(eq(communityUsers.email, email.toLowerCase()));
  });
}

export async function getCommunityUsersWithEmailConsent() {
  return accountOperation(async () => {
    const db = getDbSync();
    return db.select({ email: communityUsers.email, name: communityUsers.name }).from(communityUsers).where(eq(communityUsers.emailConsent, 1));
  });
}

// ── Push Token Registration ──

export async function registerPushToken(data: { token: string; platform?: string; communityEmail?: string }) {
  return withRetry(async () => {
    const db = getDbSync();
    const communityEmail = data.communityEmail?.trim().toLowerCase() || null;
    const existing = await db.select().from(pushTokens).where(eq(pushTokens.token, data.token)).limit(1);
    if (existing.length > 0) {
      await db.update(pushTokens).set({
        isActive: 1,
        platform: data.platform || null,
        ...(communityEmail ? { communityEmail } : {}),
      }).where(eq(pushTokens.token, data.token));
    } else {
      await db.insert(pushTokens).values({
        token: data.token,
        platform: data.platform || null,
        communityEmail,
        isActive: 1,
      });
    }
  });
}

// ── Push Notifications (additional) ──

export async function getPushTokenCount() {
  return withRetry(async () => {
    const db = getDbSync();
    const result = await db.select({ count: sql<number>`COUNT(*)` }).from(pushTokens).where(eq(pushTokens.isActive, 1));
    return result[0]?.count || 0;
  });
}

export async function getPushRegistrationStats() {
  return withRetry(async () => {
    const db = getDbSync();
    const [nativeRows, linkedDeviceRows, linkedMemberRows, webRows, communityRows] = await Promise.all([
      db.select({ count: sql<number>`COUNT(*)` }).from(pushTokens).where(eq(pushTokens.isActive, 1)),
      db.select({ count: sql<number>`COUNT(*)` }).from(pushTokens).where(and(
        eq(pushTokens.isActive, 1),
        sql`${pushTokens.communityEmail} IS NOT NULL AND ${pushTokens.communityEmail} <> ''`,
      )),
      db.select({ count: sql<number>`COUNT(DISTINCT ${pushTokens.communityEmail})` }).from(pushTokens).where(and(
        eq(pushTokens.isActive, 1),
        sql`${pushTokens.communityEmail} IS NOT NULL AND ${pushTokens.communityEmail} <> ''`,
      )),
      db.select({ count: sql<number>`COUNT(*)` }).from(webPushSubscriptions).where(eq(webPushSubscriptions.isActive, 1)),
      db.select({ count: sql<number>`COUNT(*)` }).from(communityUsers).where(eq(communityUsers.isActive, 1)),
    ]);

    const nativeDevices = Number(nativeRows[0]?.count || 0);
    const webSubscriptions = Number(webRows[0]?.count || 0);
    return {
      nativeDevices,
      webSubscriptions,
      totalSubscriptions: nativeDevices + webSubscriptions,
      linkedDevices: Number(linkedDeviceRows[0]?.count || 0),
      linkedMembers: Number(linkedMemberRows[0]?.count || 0),
      activeCommunityMembers: Number(communityRows[0]?.count || 0),
    };
  });
}

export async function getAllActivePushTokens() {
  return withRetry(async () => {
    const db = getDbSync();
    return db.select().from(pushTokens).where(eq(pushTokens.isActive, 1));
  });
}

export async function createPushMessage(data: InsertPushMessage) {
  return withRetry(async () => {
    const db = getDbSync();
    const result = await db.insert(pushMessages).values(data);
    return Number(result[0].insertId);
  });
}

/**
 * Durable, atomic reservation for one daily impulse, shared by every process.
 * Existing schema/migration: push_messages.id is a signed INT PRIMARY KEY;
 * negative -YYYYMMDD IDs do not overlap ordinary positive AUTO_INCREMENT IDs.
 * A plain INSERT (not SELECT-then-INSERT, INSERT IGNORE or an upsert) elects
 * exactly one sender. Never delete/release this row after a transport failure:
 * a timeout may mean a provider already accepted the notification. This favors
 * at-most-once attempts over retrying and possibly sending the same day twice.
 */
export async function claimDailyImpulsePush(date: string, data: Omit<InsertPushMessage, "id">): Promise<number | null> {
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T12:00:00Z`) : new Date(NaN);
  if (!Number.isFinite(parsed.getTime()) || parsed.getUTCFullYear() < 1 || parsed.toISOString().slice(0, 10) !== date) {
    throw new Error("Ungültiges Tagesimpuls-Datum.");
  }
  const messageId = -Number(date.replace(/-/g, ""));
  if (!Number.isSafeInteger(messageId) || messageId >= 0) throw new Error("Ungültiger Tagesimpuls-Claim.");
  try {
    // Intentionally no write-retry: an ambiguous DB failure must fail closed.
    await getDbSync().insert(pushMessages).values({ ...data, id: messageId });
    return messageId; // Do not use AUTO_INCREMENT insertId for explicit negative IDs.
  } catch (error: unknown) {
    const summary = databaseErrorSummary(error);
    if (summary.code === "ER_DUP_ENTRY" || summary.errno === 1062) return null;
    if (summary.retryableConnection) resetDb();
    logSafeDatabaseFailure("Tagesimpuls-Claim fehlgeschlagen", error);
    throw new Error("Tagesimpuls konnte nicht sicher reserviert werden.");
  }
}

// ── Push Token Management ──

export async function deactivatePushToken(token: string) {
  return withRetry(async () => {
    const db = getDbSync();
    await db.update(pushTokens).set({ isActive: 0 }).where(eq(pushTokens.token, token));
  });
}

export async function updatePushMessage(id: number, data: { sentSuccess?: number; sentFailed?: number }) {
  return withRetry(async () => {
    const db = getDbSync();
    await db.update(pushMessages).set(data).where(eq(pushMessages.id, id));
  });
}

export async function getPushMessageHistory() {
  return withRetry(async () => {
    const db = getDbSync();
    return db.select().from(pushMessages).orderBy(desc(pushMessages.createdAt));
  });
}

/**
 * Prüft ob heute bereits eine Push-Nachricht mit dem gegebenen Titel-Keyword gesendet wurde.
 * Verwendet UTC-Datum für den Vergleich.
 */
export async function checkIfPushSentToday(titleKeyword: string): Promise<boolean> {
  return withRetry(async () => {
    const db = getDbSync();
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const results = await db.select().from(pushMessages)
      .where(and(
        sql`${pushMessages.title} LIKE ${'%' + titleKeyword + '%'}`,
        sql`${pushMessages.createdAt} >= ${today}`
      ));
    return results.length > 0;
  });
}

// ── Community Q&A ──

export async function getAllCommunityQuestions() {
  return withRetry(async () => {
    const db = getDbSync();
    return db.select().from(communityQuestions).orderBy(desc(communityQuestions.datum));
  });
}

export async function getCommunityQuestionsByEmail(email: string) {
  if (!email.trim()) throw new Error("Verifizierte Identität erforderlich.");
  return withRetry(async () => {
    const db = getDbSync();
    return db.select().from(communityQuestions)
      .where(eq(communityQuestions.vonEmail, email.trim().toLowerCase()))
      .orderBy(desc(communityQuestions.datum));
  });
}
export async function createCommunityQuestion(data: { frage: string; von: string; vonEmail?: string }) {
  return withRetry(async () => {
    const db = getDbSync();
    const result = await db.insert(communityQuestions).values({
      frage: data.frage,
      von: data.von,
      vonEmail: data.vonEmail || null,
    });
    return Number(result[0].insertId);
  });
}

export async function answerCommunityQuestion(id: number, antwort: string) {
  return withRetry(async () => {
    const db = getDbSync();
    await db.update(communityQuestions).set({
      antwort,
      antwortDatum: new Date(),
    }).where(eq(communityQuestions.id, id));
  });
}

export async function deleteCommunityQuestion(id: number) {
  return withRetry(async () => {
    const db = getDbSync();
    await db.delete(communityQuestions).where(eq(communityQuestions.id, id));
  });
}

// ── Academy Waitlist ──

import { academyWaitlist, InsertAcademyWaitlist } from "../drizzle/schema";

export async function addAcademyWaitlist(email: string) {
  return withRetry(async () => {
    const db = getDbSync();
    await db.insert(academyWaitlist).values({ email: email.toLowerCase() });
  });
}

export async function getAcademyWaitlist() {
  return withRetry(async () => {
    const db = getDbSync();
    return db.select().from(academyWaitlist).orderBy(desc(academyWaitlist.createdAt));
  });
}

// ── Raunächte Warteliste ──
import { raunaechteWaitlist } from "../drizzle/schema";

export async function addRaunaechteWaitlist(email: string) {
  return withRetry(async () => {
    const db = getDbSync();
    await db.insert(raunaechteWaitlist).values({ email: email.toLowerCase() });
  });
}

export async function getRaunaechteWaitlist() {
  return withRetry(async () => {
    const db = getDbSync();
    return db.select().from(raunaechteWaitlist).orderBy(desc(raunaechteWaitlist.createdAt));
  });
}

// ── Raunächte Zugangscodes ──
import { raunaechteCode, InsertRaunaechteCode } from "../drizzle/schema";

export async function createRaunaechteCode(code: string, year: number) {
  return withRetry(async () => {
    const db = getDbSync();
    const result = await db.insert(raunaechteCode).values({ code, year });
    return result[0].insertId;
  });
}

export async function createRaunaechteCodesBatch(codes: string[], year: number) {
  return withRetry(async () => {
    const db = getDbSync();
    const values = codes.map(code => ({ code, year }));
    await db.insert(raunaechteCode).values(values);
    return codes.length;
  });
}

export async function validateRaunaechteCode(code: string, deviceId: string) {
  return withRetry(async () => {
    const db = getDbSync();
    const results = await db.select().from(raunaechteCode).where(eq(raunaechteCode.code, code));
    if (results.length === 0) return { valid: false, error: "Code nicht gefunden" };
    const entry = results[0];
    if (!entry.isActive) return { valid: false, error: "Code ist deaktiviert" };
    // Prüfe Geräte-Bindung
    if (entry.deviceId && entry.deviceId !== deviceId) {
      return { valid: false, error: "Code ist bereits auf einem anderen Gerät aktiviert" };
    }
    // Aktiviere den Code auf diesem Gerät
    if (!entry.deviceId) {
      await db.update(raunaechteCode)
        .set({ deviceId, activatedAt: new Date() })
        .where(and(eq(raunaechteCode.id, entry.id), eq(raunaechteCode.isActive, 1), sql`${raunaechteCode.deviceId} IS NULL`));
    }
    const confirmed = await getActiveRaunaechteAccess(code, deviceId);
    return confirmed ? { valid: true, year: confirmed.year } : { valid: false, error: "Code ist bereits vergeben oder nicht mehr gültig." };
  });
}

export async function getAllRaunaechteCodesForYear(year: number) {
  return withRetry(async () => {
    const db = getDbSync();
    return db.select().from(raunaechteCode)
      .where(eq(raunaechteCode.year, year))
      .orderBy(desc(raunaechteCode.createdAt));
  });
}

export async function deactivateRaunaechteCode(id: number) {
  return withRetry(async () => {
    const db = getDbSync();
    await db.update(raunaechteCode).set({ isActive: 0 }).where(eq(raunaechteCode.id, id));
  });
}

export async function getRaunaechteCodeStats(year: number) {
  return withRetry(async () => {
    const db = getDbSync();
    const all = await db.select().from(raunaechteCode).where(eq(raunaechteCode.year, year));
    const total = all.length;
    const activated = all.filter((c: any) => c.deviceId !== null).length;
    const available = all.filter((c: any) => c.deviceId === null && c.isActive === 1).length;
    const deactivated = all.filter((c: any) => c.isActive === 0).length;
    return { total, activated, available, deactivated };
  });
}

// ── Web Push Subscriptions ──

export async function getAllWebPushSubscriptions() {
  const conn = await getDb();
  return conn.select().from(webPushSubscriptions).where(eq(webPushSubscriptions.isActive, 1));
}

export async function saveWebPushSubscription(endpoint: string, subscription: string): Promise<void> {
  const conn = await getDb();
  await conn.insert(webPushSubscriptions).values({ endpoint, subscription }).onDuplicateKeyUpdate({ set: { subscription, isActive: 1 } });
}

export async function deactivateWebPushSubscription(id: number): Promise<void> {
  const conn = await getDb();
  await conn.update(webPushSubscriptions).set({ isActive: 0 }).where(eq(webPushSubscriptions.id, id));
}

export async function getWebPushSubscriptionCount(): Promise<number> {
  const conn = await getDb();
  const result = await conn.select({ count: sql<number>`COUNT(*)` }).from(webPushSubscriptions).where(eq(webPushSubscriptions.isActive, 1));
  return result[0]?.count ?? 0;
}

// Journalzugang: zusätzliche Browserbindung, bestehende App-Gerätebindung bleibt erhalten.
async function ensureJournalAccessTable() {
  await getPool().query(`CREATE TABLE IF NOT EXISTS raunaechte_journal_access (
    codeId INT PRIMARY KEY, browserHash VARCHAR(64) NOT NULL, createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  )`);
}
export async function getActiveRaunaechteAccess(code: string, deviceId: string) {
  return withRetry(async () => {
    const [rows] = await getPool().execute<mysql.RowDataPacket[]>("SELECT id, year FROM raunaechte_codes WHERE code = ? AND deviceId = ? AND isActive = 1", [code, deviceId]);
    return rows[0] ? { id: Number(rows[0].id), year: Number(rows[0].year) } : null;
  });
}
export async function bindRaunaechteJournal(codeId: number, browserId: string) {
  const { createHash } = await import("node:crypto");
  const hash = createHash("sha256").update(browserId).digest("hex");
  await ensureJournalAccessTable();
  await getPool().execute("INSERT IGNORE INTO raunaechte_journal_access (codeId,browserHash) SELECT id, ? FROM raunaechte_codes WHERE id = ? AND isActive = 1", [hash, codeId]);
  return getActiveRaunaechteJournal(codeId, browserId);
}
export async function bindRaunaechteJournalByCode(code: string, browserId: string) {
  const [rows] = await getPool().execute<mysql.RowDataPacket[]>("SELECT id FROM raunaechte_codes WHERE code = ? AND isActive = 1", [code]);
  if (!rows[0]) return null;
  return bindRaunaechteJournal(rows[0].id, browserId);
}
export async function getActiveRaunaechteJournal(codeId: number, browserId: string) {
  const { createHash } = await import("node:crypto");
  const hash = createHash("sha256").update(browserId).digest("hex");
  await ensureJournalAccessTable();
  const [rows] = await getPool().execute<mysql.RowDataPacket[]>("SELECT c.id,c.year FROM raunaechte_codes c JOIN raunaechte_journal_access j ON j.codeId = c.id WHERE c.id = ? AND c.isActive = 1 AND j.browserHash = ?", [codeId, hash]);
  return rows[0] ? { id: Number(rows[0].id), year: Number(rows[0].year) } : null;
}
