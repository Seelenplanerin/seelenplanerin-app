import { createHash, createHmac, scryptSync, timingSafeEqual, randomBytes } from "node:crypto";
import type { Express } from "express";
import { requestRateLimit, verifyJournalPassword } from "./security-rest-auth";

export function verifyAdminPassword(password: unknown): boolean {
  const expected = process.env.RAUHNAECHTE_ADMIN_PASSWORD;
  if (!expected || expected.length < 12 || expected.length > 256 || typeof password !== "string" || password.length > 256) return false;
  const salt = "seelenplanerin-rauh-admin-v1";
  return timingSafeEqual(scryptSync(password, salt, 32), scryptSync(expected, salt, 32));
}
function key() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) throw new Error("Admin-Anmeldung ist nicht eingerichtet.");
  // Password rotation invalidates old sessions without persisting new records.
  const credential = process.env.RAUHNAECHTE_ADMIN_PASSWORD_HASH || process.env.RAUHNAECHTE_ADMIN_PASSWORD;
  if (!credential) throw new Error("Admin-Anmeldung ist nicht eingerichtet.");
  return createHmac("sha256", secret).update(`rauhnaechte-admin-session-v2:${createHash("sha256").update(credential).digest("hex")}`).digest();
}
const revoked = new Map<string, number>();
function cleanup(now: number) { for (const [nonce, exp] of revoked) if (exp <= now) revoked.delete(nonce); }
export function issueRauhAdminToken(): string {
  const now = Date.now();
  const body = Buffer.from(JSON.stringify({ scope: "rauh-admin", iat: now, exp: now + 8 * 60 * 60_000, nonce: randomBytes(24).toString("hex") })).toString("base64url");
  return body + "." + createHmac("sha256", key()).update(body).digest("base64url");
}
export function verifyRauhAdminToken(token: string, now = Date.now()): boolean {
  try {
    if (typeof token !== "string" || token.length > 2048) return false;
    const [body, sig, extra] = token.split(".");
    if (!body || !sig || extra) return false;
    const expected = createHmac("sha256", key()).update(body).digest(), actual = Buffer.from(sig, "base64url");
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return false;
    const payload = JSON.parse(Buffer.from(body, "base64url").toString());
    cleanup(now);
    return payload.scope === "rauh-admin" && Number.isFinite(payload.iat) && payload.iat <= now && Number.isFinite(payload.exp) && payload.exp > now && payload.exp - payload.iat <= 8 * 60 * 60_000 && typeof payload.nonce === "string" && /^[a-f0-9]{48}$/.test(payload.nonce) && !revoked.has(payload.nonce);
  } catch { return false; }
}
export function revokeRauhAdminToken(token: string): boolean {
  if (!verifyRauhAdminToken(token)) return false;
  // Never evict a live revocation and thereby restore an old session.
  if (revoked.size >= 10000) return false;
  const claims = JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString());
  revoked.set(claims.nonce, claims.exp);
  return true;
}
export function registerRauhAdminAuth(app: Express) {
  app.get("/api/rauhnaechte/admin/me", (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    const value = req.headers["x-rauh-admin-token"];
    const token = typeof value === "string" ? value : req.headers.authorization?.replace(/^Bearer\s+/i, "") || "";
    if (!verifyRauhAdminToken(token)) { res.status(401).json({ error: "Admin-Anmeldung erforderlich." }); return; }
    res.json({ admin: true });
  });
  app.post("/api/rauhnaechte/admin/login", requestRateLimit(10), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      if ((!process.env.RAUHNAECHTE_ADMIN_PASSWORD && !process.env.RAUHNAECHTE_ADMIN_PASSWORD_HASH) || (process.env.JWT_SECRET?.length || 0) < 32) { res.status(503).json({ error: "Sichere Admin-Anmeldung muss zuerst eingerichtet werden." }); return; }
      const valid = process.env.RAUHNAECHTE_ADMIN_PASSWORD_HASH
        ? await verifyJournalPassword(req.body?.password, process.env.RAUHNAECHTE_ADMIN_PASSWORD_HASH)
        : verifyAdminPassword(req.body?.password);
      if (!valid) { res.status(401).json({ error: "Admin-Anmeldung fehlgeschlagen." }); return; }
      res.json({ token: issueRauhAdminToken(), expiresIn: 8 * 60 * 60 });
    } catch { res.status(503).json({ error: "Admin-Anmeldung nicht verfügbar." }); }
  });
  app.post("/api/rauhnaechte/admin/logout", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const value = req.headers["x-rauh-admin-token"];
    const token = typeof value === "string" ? value : req.headers.authorization?.replace(/^Bearer\s+/i, "") || "";
    if (!revokeRauhAdminToken(token)) { res.status(401).json({ error: "Sitzung konnte nicht widerrufen werden." }); return; }
    res.json({ success: true });
  });
}
