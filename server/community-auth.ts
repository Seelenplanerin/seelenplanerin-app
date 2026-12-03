import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { TRPCError } from "@trpc/server";
import type { CommunityUser } from "../drizzle/schema";
import type { TrpcContext } from "./_core/context";
import { getCommunityUserByEmail } from "./db";
import { verifyRauhAdminToken } from "./rauhnaechte-admin-auth";
import { isCommunityPasswordHash } from "./community-password";
export { hashCommunityPassword, verifyCommunityPassword } from "./community-password";

export const COMMUNITY_SESSION_MS = 8 * 60 * 60_000;
export const COMMUNITY_LOGIN_ERROR = "Anmeldung nicht möglich. Bitte prüfe deine Zugangsdaten oder kontaktiere die Seelenplanerin.";
export const COMMUNITY_RECOVERY_MESSAGE = "Bitte kontaktiere hallo@seelenplanerin.de für Unterstützung mit deinem Zugang. Hier wird kein Passwort zurückgesetzt.";
function key(purpose: string): Buffer {
  const secret = process.env.COMMUNITY_SESSION_SECRET || process.env.JWT_SECRET;
  if (!secret || secret.length < 32) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Community-Anmeldung ist noch nicht sicher eingerichtet." });
  return createHmac("sha256", secret).update(`community-v1:${purpose}`).digest();
}
function mac(value: string, purpose: string): Buffer {
  return createHmac("sha256", key(purpose)).update(value).digest();
}
function equal(a: Buffer, b: Buffer): boolean {
  return a.length === b.length && timingSafeEqual(a, b);
}
function fingerprint(user: CommunityUser): string {
  return mac(`${user.id}:${user.password}`, "password-fingerprint").toString("base64url");
}
type Claims = { scope: "community"; sub: number; email: string; pwd: string; iat: number; exp: number; nonce: string };
const revoked = new Map<string, number>();
function cleanupRevocations(now: number) {
  for (const [nonce, exp] of revoked) if (exp <= now) revoked.delete(nonce);
}
export function issueCommunityToken(user: CommunityUser, now = Date.now()): string {
  if (user.isActive !== 1 || !isCommunityPasswordHash(user.password)) throw new TRPCError({ code: "UNAUTHORIZED", message: COMMUNITY_LOGIN_ERROR });
  const claims: Claims = { scope: "community", sub: user.id, email: user.email.toLowerCase(), pwd: fingerprint(user), iat: now, exp: now + COMMUNITY_SESSION_MS, nonce: randomBytes(24).toString("hex") };
  const body = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return `${body}.${mac(body, "signature").toString("base64url")}`;
}
export function verifyCommunityToken(token: string, now = Date.now()): Claims | null {
  try {
    if (token.length > 4096) return null;
    const [body, sig, extra] = token.split(".");
    if (!body || !sig || extra || !equal(mac(body, "signature"), Buffer.from(sig, "base64url"))) return null;
    const c = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Claims;
    cleanupRevocations(now);
    if (c.scope !== "community" || !Number.isSafeInteger(c.sub) || c.sub < 1 || typeof c.email !== "string" || c.email.length > 320 || typeof c.pwd !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(c.pwd) || typeof c.nonce !== "string" || !/^[a-f0-9]{48}$/.test(c.nonce) || !Number.isSafeInteger(c.iat) || !Number.isSafeInteger(c.exp) || c.iat > now || c.exp <= c.iat || c.exp <= now || c.exp - c.iat > COMMUNITY_SESSION_MS || revoked.has(c.nonce)) return null;
    return c;
  } catch { return null; }
}
function header(ctx: TrpcContext, name: string): string {
  const value = ctx.req.headers[name];
  return typeof value === "string" ? value : "";
}
export function communityRequestToken(ctx: TrpcContext): string {
  // A separate header preserves an independently authenticated OAuth/Admin bearer.
  return header(ctx, "x-community-token") || header(ctx, "authorization").replace(/^Bearer\s+/i, "");
}
export function isVerifiedAdmin(ctx: TrpcContext): boolean {
  return ctx.user?.role === "admin" || verifyRauhAdminToken(header(ctx, "x-rauh-admin-token")) || verifyRauhAdminToken(header(ctx, "authorization").replace(/^Bearer\s+/i, ""));
}
export async function requireCommunitySession(ctx: TrpcContext): Promise<CommunityUser> {
  ctx.res.setHeader?.("Cache-Control", "no-store");
  const claims = verifyCommunityToken(communityRequestToken(ctx));
  if (claims) {
    try {
      const user = await getCommunityUserByEmail(claims.email);
      if (user && user.id === claims.sub && user.email.toLowerCase() === claims.email && user.isActive === 1 && isCommunityPasswordHash(user.password) && equal(Buffer.from(claims.pwd), Buffer.from(fingerprint(user)))) return user;
    } catch {
      // Never serialize a DB/driver error (it may contain query parameters or credentials).
      throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Die Sitzung kann derzeit nicht sicher bestätigt werden." });
    }
  }
  throw new TRPCError({ code: "UNAUTHORIZED", message: "Bitte melde dich erneut in der Community an." });
}
export function revokeCommunityToken(token: string): void {
  const claims = verifyCommunityToken(token);
  // Process-local revocation until expiry; a shared revocation store is needed for multi-instance deployments.
  if (claims) revoked.set(claims.nonce, claims.exp);
}
export function publicCommunityUser(user: CommunityUser) {
  return { id: user.id, email: user.email, name: user.name, isActive: user.isActive, mustChangePassword: user.mustChangePassword === 1 };
}
export function adminCommunityUser(user: CommunityUser) {
  // Explicit allowlist: future password hashes/provider tokens must never become response fields.
  return { id: user.id, email: user.email, name: user.name, isActive: user.isActive, mustChangePassword: user.mustChangePassword,
    emailConsent: user.emailConsent, emailConsentDate: user.emailConsentDate, createdAt: user.createdAt };
}
const attempts = new Map<string, { count: number; exp: number }>();
/** Fixed-window per peer AND per account, shared across tRPC batch calls; never trust X-Forwarded-For here. */
export function consumeCommunityLoginAttempt(ip: string, email: string, now = Date.now()): boolean {
  for (const [k, entry] of attempts) if (entry.exp <= now) attempts.delete(k);
  const keys = [`ip:${ip}`, `account:${email.trim().toLowerCase()}`];
  const allowed = keys.every(k => (attempts.get(k)?.count ?? 0) < (k.startsWith("ip:") ? 30 : 10));
  if (!allowed) return false;
  // Bound unauthenticated memory growth; fail closed until the next window frees capacity.
  if (attempts.size > 20_000 && keys.some(k => !attempts.has(k))) return false;
  for (const k of keys) {
    const entry = attempts.get(k) ?? { count: 0, exp: now + 15 * 60_000 };
    entry.count++; attempts.set(k, entry);
  }
  return true;
}
export function isHttpsAudioUrl(value: string): boolean {
  try { const url = new URL(value); return url.protocol === "https:" && !!url.hostname && !url.username && !url.password; } catch { return false; }
}
/** Kept on the server only; access does not introduce a new membership tier. */
export function communityPremiumMedia() {
  return { mantraAudioUrl: "https://files.manuscdn.com/user_upload_by_module/session_file/310519663350288528/jEDpvKWUVuUWSAfe.mp3" };
}
