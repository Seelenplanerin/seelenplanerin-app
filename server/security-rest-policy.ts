import type { Request, RequestHandler } from "express";
import { verifyRauhAdminToken } from "./rauhnaechte-admin-auth";
import { requestRateLimit } from "./security-rest-auth";
import { COOKIE_NAME } from "../shared/const";
import { jwtVerify } from "jose";
import { consumeAudioUploadGrant } from "./security-rest-upload";

/** Every REST route must be classified here before it is reachable. tRPC has its own per-procedure policy. */
export const REST_ADMIN_ROUTES = [
  "POST /api/get-upload-url", "POST /api/confirm-upload", "POST /api/upload-audio",
  "POST /api/web-push/send", "GET /api/web-push/count", "GET /api/readiness",
  "POST /api/send-daily-impuls", "POST /api/send-portaltag-push",
] as const;
export const REST_DISABLED_ROUTES = ["/api/run-migrations", "/api/test-email", "/api/db-reset", "/api/db-diagnose", "/api/db-kill-stuck", "/api/audio-proxy"] as const;
const exact = new Set([
  "GET /api/health", "GET /api", "GET /api/portaltage-status",
  "POST /api/oauth/start", "GET /api/oauth/callback", "POST /api/oauth/mobile", "GET /api/auth/me", "POST /api/auth/logout", "POST /api/auth/session",
  "POST /api/rauhnaechte/admin/login", "POST /api/rauhnaechte/admin/logout", "GET /api/rauhnaechte/admin/me",
  "POST /api/rauhnaechte/access/check", "POST /api/rauhnaechte/day", "POST /api/rauhnaechte/journal/ticket",
  "POST /api/rauhnaechte/journal/session", "POST /api/rauhnaechte/journal/document",
  "POST /api/web-push/subscribe", "POST /api/raunaechte-waitlist",
  "POST /api/seelenjournal/login", "POST /api/seelenjournal/logout", "POST /api/seelenjournal/admin/login", "POST /api/seelenjournal/admin/logout",
  "GET /api/seelenjournal/me", "GET /api/seelenjournal/entries", "GET /api/seelenjournal/messages", "POST /api/seelenjournal/messages",
  "POST /api/seelenjournal/messages/read", "GET /api/seelenjournal/unread-count", "POST /api/seelenjournal/admin/upload",
  "GET /api/seelenjournal/admin/clients", "POST /api/seelenjournal/admin/clients",
]);
const dynamic = [
  /^GET \/api\/seelenjournal\/(?:entries|download)\/[1-9]\d*$/,
  /^(?:PUT|DELETE) \/api\/seelenjournal\/admin\/clients\/[1-9]\d*$/,
  /^(?:GET|POST) \/api\/seelenjournal\/admin\/clients\/[1-9]\d*\/(?:entries|messages)$/,
  /^POST \/api\/seelenjournal\/admin\/clients\/[1-9]\d*\/messages\/read$/,
  /^(?:PUT|DELETE) \/api\/seelenjournal\/admin\/entries\/[1-9]\d*$/,
  /^DELETE \/api\/seelenjournal\/admin\/attachments\/[1-9]\d*$/,
  /^GET \/api\/private-audio\/(?:mantra|[1-9]\d*)(?:\/(?:ticket|playback))?$/,
];
export function normalizedApiPath(req: Request): string { return req.path.replace(/\/+$/, "") || "/"; }
export function restRouteClass(method: string, pathname: string): "admin" | "disabled" | "known" | "unknown" {
  const path = pathname.replace(/\/+$/, "") || "/";
  // HEAD must not issue or consume tickets via Express's implicit GET fallback.
  if (method === "HEAD" && /^\/api\/private-audio\/(?:mantra|[1-9]\d*)\/(?:ticket|playback)$/.test(path)) return "unknown";
  const verb = method === "HEAD" ? "GET" : method;
  if ((REST_DISABLED_ROUTES as readonly string[]).includes(path)) return "disabled";
  const key = `${verb} ${path}`;
  if ((REST_ADMIN_ROUTES as readonly string[]).includes(key)) return "admin";
  if (exact.has(key) || dynamic.some(pattern => pattern.test(key))) return "known";
  if ((verb === "GET" || verb === "POST") && /^\/api\/trpc(?:\/[^/]+)?$/.test(path)) return "known";
  if (verb === "GET" && /^\/api\/(?:app(?:\/.*)?|_expo\/.*|assets\/.*|favicon\.ico)$/.test(path)) return "known";
  return "unknown";
}
export const requireRestAdmin: RequestHandler = async (req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  const header = req.headers["x-rauh-admin-token"];
  const token = typeof header === "string" ? header : req.headers.authorization?.replace(/^Bearer\s+/i, "") || "";
  if (verifyRauhAdminToken(token)) { next(); return; }
  // Verify OAuth locally and read the administrator record, without authenticateRequest's implicit DB writes.
  try {
    const cookie = (req.headers.cookie || "").split(";").map(part => part.trim()).find(part => part.startsWith(`${COOKIE_NAME}=`))?.slice(COOKIE_NAME.length + 1);
    if (!token && !cookie) { res.status(401).json({ error: "Sichere Admin-Anmeldung erforderlich" }); return; }
    const secret = process.env.JWT_SECRET;
    const raw = token || (cookie ? decodeURIComponent(cookie) : "");
    if (!secret || secret.length < 32 || !process.env.VITE_APP_ID || raw.length > 4096) throw new Error("Unauthorized");
    const { payload } = await jwtVerify(raw, new TextEncoder().encode(secret), { algorithms: ["HS256"], requiredClaims: ["exp"] });
    if (payload.appId === process.env.VITE_APP_ID && typeof payload.openId === "string" && payload.openId && Number.isFinite(payload.exp)) {
      const db = await import("./db");
      const user = await db.getUserByOpenId(payload.openId);
      if (user?.role === "admin") { next(); return; }
    }
  } catch { /* fail closed */ }
  res.status(401).json({ error: "Sichere Admin-Anmeldung erforderlich" });
};
const publicThrottle = requestRateLimit(30);
export const restSecurityGate: RequestHandler = (req, res, next) => {
  // Reject encoded separators and dot-segments before static/SPA routes can resolve filesystem paths.
  try {
    const decoded = decodeURIComponent(req.path);
    if (decoded.includes("\\") || decoded.includes("\0") || decoded.split("/").some(part => part === "." || part === "..")) { res.status(404).json({ error: "API-Endpunkt nicht gefunden" }); return; }
  } catch { res.status(404).json({ error: "API-Endpunkt nicht gefunden" }); return; }
  const route = restRouteClass(req.method, req.path);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  if (route === "disabled") { res.status(410).json({ error: "Dieser unsichere Altendpunkt ist deaktiviert." }); return; }
  if (route === "unknown") { res.status(404).json({ error: "API-Endpunkt nicht gefunden" }); return; }
  if (route === "admin") {
    if (req.method === "POST" && normalizedApiPath(req) === "/api/upload-audio" && req.headers["x-upload-token"]) { consumeAudioUploadGrant(req, res, next); return; }
    requireRestAdmin(req, res, next); return;
  }
  if (["/api/raunaechte-waitlist", "/api/web-push/subscribe", "/api/oauth/start", "/api/oauth/callback", "/api/oauth/mobile", "/api/auth/session"].includes(normalizedApiPath(req))) { publicThrottle(req, res, next); return; }
  next();
};
export function trustedOrigins(): Set<string> {
  const values = ["https://www.app.dieseelenplanerin.de", "https://app.dieseelenplanerin.de", ...(process.env.CORS_ALLOWED_ORIGINS || "").split(",")];
  if (process.env.SEELENPLAN_PREVIEW === "1" || process.env.NODE_ENV !== "production") {
    values.push("http://localhost:8081", "http://localhost:3000", process.env.EXPO_WEB_PREVIEW_URL || "", process.env.EXPO_PACKAGER_PROXY_URL || "");
  }
  return new Set(values.flatMap(value => { try { return [new URL(value.trim()).origin]; } catch { return []; } }));
}
export const restCors: RequestHandler = (req, res, next) => {
  const origin = req.headers.origin;
  if (origin && !trustedOrigins().has(origin)) { res.status(403).json({ error: "Ursprung nicht erlaubt" }); return; }
  if (origin) { res.setHeader("Access-Control-Allow-Origin", origin); res.vary("Origin"); res.setHeader("Access-Control-Allow-Credentials", "true"); }
  res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, POST, PUT, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Community-Token, X-Rauh-Admin-Token, X-Upload-Token");
  if (req.method === "OPTIONS") { res.sendStatus(204); return; }
  next();
};
