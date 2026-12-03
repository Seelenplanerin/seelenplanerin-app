import { createHash, randomBytes } from "node:crypto";
import { hashCommunityPassword, verifyCommunityPassword, isCommunityPasswordHash } from "./community-password";
import type { RequestHandler } from "express";

/** Process-local, opaque sessions: no default signing secret; restart invalidates all sessions. */
type Claims = { role: "admin" | "client"; clientId?: number; exp: number };
const sessions = new Map<string, Claims>();
const downloads = new Map<string, { session: string; attachmentId: number; exp: number }>();
const digest = (token: string) => createHash("sha256").update(token).digest("hex");
function clean() {
  const now = Date.now();
  for (const [key, claims] of sessions) if (claims.exp <= now) sessions.delete(key);
  for (const [key, claims] of downloads) if (claims.exp <= now || !sessions.has(claims.session)) downloads.delete(key);
}
export function issueJournalSession(role: Claims["role"], clientId?: number): string {
  clean();
  if (sessions.size >= 10000) throw new Error("Sitzungskapazität erreicht");
  if (role === "client" && (!Number.isSafeInteger(clientId) || clientId! <= 0)) throw new Error("Ungültige Sitzung");
  const token = randomBytes(32).toString("base64url");
  sessions.set(digest(token), { role, clientId, exp: Date.now() + (role === "admin" ? 8 : 24) * 3600000 });
  return token;
}
export function verifyJournalSession(token: unknown): Claims | null {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const key = digest(token), claims = sessions.get(key);
  if (!claims || claims.exp <= Date.now()) { sessions.delete(key); return null; }
  return claims;
}
export function revokeJournalSession(token: string) { sessions.delete(digest(token)); clean(); }
export function revokeClientJournalSessions(clientId: number) {
  for (const [key, claims] of sessions) if (claims.role === "client" && claims.clientId === clientId) sessions.delete(key);
  clean();
}
export function issueAttachmentTicket(token: string, attachmentId: number): string {
  if (!verifyJournalSession(token)) throw new Error("Ungültige Sitzung");
  clean();
  if (downloads.size >= 20000) throw new Error("Downloadkapazität erreicht");
  const ticket = randomBytes(32).toString("base64url");
  downloads.set(digest(ticket), { session: digest(token), attachmentId, exp: Date.now() + 5 * 60000 });
  return ticket;
}
export function verifyAttachmentTicket(ticket: unknown, attachmentId: number): Claims | null {
  if (typeof ticket !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(ticket)) return null;
  const claim = downloads.get(digest(ticket));
  if (!claim || claim.attachmentId !== attachmentId || claim.exp <= Date.now()) return null;
  const session = sessions.get(claim.session);
  return session && session.exp > Date.now() ? session : null;
}
export function validPassword(password: unknown): password is string {
  return typeof password === "string" && password.length >= 12 && password.length <= 255;
}
export async function hashJournalPassword(password: string): Promise<string> {
  if (!validPassword(password)) throw new Error("Passwort muss 12 bis 255 Zeichen lang sein");
  return hashCommunityPassword(password);
}
export const isJournalPasswordHash = isCommunityPasswordHash;
/** Offline migration preserves existing short passwords, using the SAME format as Community/login. */
export async function hashJournalPasswordForMigration(password: string): Promise<string> {
  return hashCommunityPassword(password);
}
export async function verifyJournalPassword(password: unknown, encoded: unknown): Promise<boolean> {
  return verifyCommunityPassword(typeof password === "string" ? password : "", typeof encoded === "string" ? encoded : undefined);
}
export function redactJournalClient(client: Record<string, any>) {
  const { password: _password, passwordHash: _passwordHash, ...safe } = client;
  return safe;
}
/** Bounded process-local throttle. Do not trust arbitrary X-Forwarded-For headers. */
export function requestRateLimit(limit: number, windowMs = 15 * 60000): RequestHandler {
  const attempts = new Map<string, { count: number; expires: number }>();
  return (req, res, next) => {
    const now = Date.now();
    for (const [key, value] of attempts) if (value.expires <= now) attempts.delete(key);
    const key = req.ip || req.socket.remoteAddress || "unknown";
    if (!attempts.has(key) && attempts.size >= 10000) { res.status(429).json({ error: "Bitte später erneut versuchen" }); return; }
    const entry = attempts.get(key) || { count: 0, expires: now + windowMs };
    attempts.set(key, entry); entry.count++;
    if (entry.count > limit) { res.setHeader("Retry-After", Math.ceil((entry.expires - now) / 1000)); res.status(429).json({ error: "Zu viele Versuche. Bitte später erneut versuchen." }); return; }
    next();
  };
}
