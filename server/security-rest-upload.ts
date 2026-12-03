import { createHash, randomBytes } from "node:crypto";
import type { RequestHandler } from "express";
const grants = new Map<string, { key: string; mimeType: string; expires: number }>();
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
function cleanup() { for (const [key, grant] of grants) if (grant.expires <= Date.now()) grants.delete(key); }
export function issueAudioUploadGrant(fileName: unknown, mimeType: unknown): { key: string; uploadUrl: string; headers: Record<string, string> } {
  if (typeof fileName !== "string" || !fileName || fileName.length > 255 || typeof mimeType !== "string" || !["audio/mpeg", "audio/mp4", "audio/wav", "audio/x-wav", "audio/ogg", "audio/webm"].includes(mimeType)) throw new Error("Ungültige Audiodatei");
  cleanup(); if (grants.size >= 1000) throw new Error("Uploadkapazität erreicht");
  const token = randomBytes(32).toString("base64url"), safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
  const key = `audio/${randomBytes(16).toString("hex")}-${safeName}`;
  grants.set(hash(token), { key, mimeType, expires: Date.now() + 2 * 60000 });
  const origin = new URL(process.env.PUBLIC_APP_ORIGIN || "https://www.app.dieseelenplanerin.de");
  if (origin.protocol !== "https:" && process.env.NODE_ENV === "production") throw new Error("Uploadursprung nicht eingerichtet");
  return { key, uploadUrl: `${origin.origin}/api/upload-audio`, headers: { "X-Upload-Token": token } };
}
/** Called by the inventory gate before multipart parsing or storage calls. The ticket is one use. */
export const consumeAudioUploadGrant: RequestHandler = (req, res, next) => {
  const token = req.headers["x-upload-token"];
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) { res.status(401).json({ error: "Upload-Anmeldung erforderlich" }); return; }
  cleanup(); const key = hash(token), grant = grants.get(key); grants.delete(key);
  if (!grant || grant.expires <= Date.now()) { res.status(401).json({ error: "Uploadticket ungültig oder abgelaufen" }); return; }
  (req as any).audioUploadGrant = grant;
  next();
};
