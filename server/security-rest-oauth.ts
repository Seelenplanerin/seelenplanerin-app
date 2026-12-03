import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { Request, Response } from "express";
import { parse } from "cookie";
import { trustedOrigins } from "./security-rest-policy";
const pending = new Map<string, { redirectUri: string; binding: string; platform: "web" | "native"; expires: number }>();
const COOKIE = "oauth_login_binding";
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
function cleanup() { for (const [state, grant] of pending) if (grant.expires <= Date.now()) pending.delete(state); }
export function beginOAuth(req: Request, res: Response) {
  cleanup();
  const { redirectUri, platform } = req.body || {};
  if (typeof redirectUri !== "string" || !["web", "native"].includes(platform) || pending.size >= 5000) { res.status(400).json({ error: "Ungültiger Anmeldestart" }); return; }
  let redirect: URL;
  try { redirect = new URL(redirectUri, process.env.PUBLIC_APP_ORIGIN || "https://www.app.dieseelenplanerin.de"); } catch { res.status(400).json({ error: "Ungültige Rücksprungadresse" }); return; }
  const nativeUri = process.env.OAUTH_NATIVE_REDIRECT_URI || "manus20260225100439://oauth/callback";
  if ((platform === "web" && (!trustedOrigins().has(redirect.origin) || redirect.pathname !== "/api/oauth/callback" || redirect.search || redirect.hash || redirect.username || redirect.password)) || (platform === "native" && redirect.href !== nativeUri)) { res.status(400).json({ error: "Rücksprungadresse nicht erlaubt" }); return; }
  const portal = process.env.OAUTH_PORTAL_URL || process.env.EXPO_PUBLIC_OAUTH_PORTAL_URL;
  const appId = process.env.VITE_APP_ID;
  let url: URL;
  try { url = new URL("app-auth", `${portal?.replace(/\/+$/, "")}/`); if (url.protocol !== "https:" || !appId) throw new Error(); }
  catch { res.status(503).json({ error: "OAuth-Anmeldung nicht eingerichtet" }); return; }
  const state = randomBytes(32).toString("base64url"), verifier = randomBytes(32).toString("base64url");
  pending.set(state, { redirectUri: redirect.href, binding: digest(verifier), platform, expires: Date.now() + 10 * 60000 });
  if (platform === "web") res.cookie(COOKIE, verifier, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/api/oauth", maxAge: 10 * 60000 });
  url.searchParams.set("appId", appId!); url.searchParams.set("redirectUri", redirect.href); url.searchParams.set("state", state); url.searchParams.set("type", "signIn");
  res.setHeader("Cache-Control", "no-store");
  res.json({ loginUrl: url.href, state, ...(platform === "native" ? { verifier } : {}) });
}
/** State is consumed before any token exchange, DB write or session cookie. */
export function consumeOAuthState(req: Request, state: unknown, platform: "web" | "native"): string | null {
  cleanup();
  if (typeof state !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(state)) return null;
  const grant = pending.get(state);
  if (!grant || grant.platform !== platform || grant.expires <= Date.now()) return null;
  const verifier = platform === "web" ? parse(req.headers.cookie || "")[COOKIE] : req.body?.verifier;
  if (typeof verifier !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(verifier) || !timingSafeEqual(Buffer.from(digest(verifier)), Buffer.from(grant.binding))) return null;
  pending.delete(state);
  return grant.redirectUri;
}
