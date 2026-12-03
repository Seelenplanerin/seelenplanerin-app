import type { Express, Request, Response } from "express";
import { randomBytes } from "node:crypto";
import { pipeline } from "node:stream/promises";
import { authorizePrivateAudio, type PrivateAudioAuthorization } from "./private-audio-auth";
import { communityPremiumMedia } from "./community-auth";
import { getActiveMeditations } from "./db";
import { openPrivateAudioSource, type AudioSource } from "./private-audio-source";
import type { Meditation } from "../drizzle/schema";

export const PRIVATE_AUDIO_TICKET_MS = 60_000;
/** Absolute wall-clock bound, including pauses. Ranges/HEAD never extend it. */
export const PRIVATE_AUDIO_PLAYBACK_MS = 2 * 60 * 60_000;
type Grant = { id: string; expiresAt: number; headers: Record<string, string> };
const tickets = new Map<string, Grant>();
const playbacks = new Map<string, Grant>();
export type PrivateAudioId = number | "mantra";

/** A reference, NOT a grant. Never embed origins or credentials in public responses. */
export function protectedAudioUrlFor(id: PrivateAudioId): string {
  const value = String(id);
  if (!validId(value)) throw new Error("Ungültige Audio-ID");
  return `/api/private-audio/${value}`;
}
function validId(id: string): boolean {
  return id === "mantra" || /^[1-9]\d{0,9}$/.test(id);
}
function noStore(res: Response) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cross-Origin-Resource-Policy", "same-site");
  res.setHeader("Vary", "Authorization, X-Community-Token, X-Rauh-Admin-Token");
}
async function authorize(req: Request, res: Response, savedHeaders?: Record<string, string>): Promise<PrivateAudioAuthorization> {
  // Reconstruct only the ONE original credential, never a cached authorization boolean.
  const authReq = savedHeaders ? Object.assign(Object.create(req), { headers: savedHeaders }) as Request : req;
  return authorizePrivateAudio(authReq, res);
}
async function resolveSource(id: string): Promise<AudioSource | null> {
  if (id === "mantra") return { id, origin: communityPremiumMedia().mantraAudioUrl };
  const rows: Meditation[] = await getActiveMeditations();
  const row = rows.find(m => String(m.id) === id && m.isActive === 1 && m.isPremium === 1);
  return row ? { id, origin: row.audioUrl } : null;
}
function purgeGrants(now: number) {
  for (const store of [tickets, playbacks]) for (const [key, value] of store) if (value.expiresAt <= now) store.delete(key);
}
function fail(res: Response, status: number) {
  if (!res.headersSent) {
    // Content-Length may have been set before an upstream stream failed.
    res.removeHeader("Content-Length");
    res.status(status).json({ error: status === 401 ? "Bitte erneut anmelden." : status === 404 ? "Audio nicht verfügbar." : "Audio kann nicht geladen werden." });
  } else res.destroy();
}
function grantFor(store: Map<string, Grant>, key: unknown, id: string): Grant | undefined {
  if (typeof key !== "string" || !/^[\w-]{43}$/.test(key)) return;
  const grant = store.get(key);
  return grant && grant.id === id && grant.expiresAt > Date.now() ? grant : undefined;
}
function sameCredential(a: Record<string, string>, b: Record<string, string>): boolean {
  return Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([name, value]) => b[name] === value);
}
export const privateAudioTicketHandler = async (req: Request, res: Response): Promise<void> => {
  noStore(res);
  try {
    const id = String(req.params.id);
    if (!validId(id) || Object.keys(req.query).length) { fail(res, 404); return; }
    let auth: PrivateAudioAuthorization;
    try { auth = await authorize(req, res); } catch { fail(res, 401); return; }
    if (!await resolveSource(id)) { fail(res, 404); return; }
    const now = Date.now();
    purgeGrants(now);
    if (tickets.size + playbacks.size >= 5_000) { fail(res, 503); return; }
    const ticket = randomBytes(32).toString("base64url");
    const expiresAt = Math.min(now + PRIVATE_AUDIO_TICKET_MS, auth.expiresAt ?? Infinity);
    if (expiresAt <= now) { fail(res, 401); return; }
    tickets.set(ticket, { id, expiresAt, headers: auth.headers });
    res.json({ url: `${protectedAudioUrlFor(id === "mantra" ? id : Number(id))}/playback?ticket=${ticket}`, expiresAt });
  } catch { fail(res, 503); }
};
/** One-time authenticated entry, not a media URL or redirect. No cookies/anonymous exchange. */
export const privateAudioPlaybackHandler = async (req: Request, res: Response): Promise<void> => {
  noStore(res);
  try {
    const id = String(req.params.id);
    if (!validId(id) || req.method !== "GET" || Object.keys(req.query).some(k => k !== "ticket")) { fail(res, 404); return; }
    purgeGrants(Date.now());
    const grant = grantFor(tickets, req.query.ticket, id);
    if (!grant) { fail(res, 401); return; }
    let auth: PrivateAudioAuthorization;
    try { auth = await authorize(req, res); } catch { fail(res, 401); return; }
    if (!sameCredential(auth.headers, grant.headers)) { fail(res, 401); return; }
    // Recheck after async auth; synchronous consumption prevents concurrent reuse.
    if (grantFor(tickets, req.query.ticket, id) !== grant) { fail(res, 401); return; }
    tickets.delete(req.query.ticket as string);
    if (!await resolveSource(id)) { fail(res, 404); return; }
    const now = Date.now();
    const expiresAt = Math.min(now + PRIVATE_AUDIO_PLAYBACK_MS, auth.expiresAt ?? Infinity);
    if (expiresAt <= now || grant.expiresAt <= now) { fail(res, 401); return; }
    purgeGrants(now);
    if (tickets.size + playbacks.size >= 5_000) { fail(res, 503); return; }
    const playback = randomBytes(32).toString("base64url");
    playbacks.set(playback, { id, expiresAt, headers: grant.headers });
    res.json({ url: `${protectedAudioUrlFor(id === "mantra" ? id : Number(id))}?playback=${playback}`, expiresAt });
  } catch { fail(res, 503); }
};
export const privateAudioStreamHandler = async (req: Request, res: Response): Promise<void> => {
  noStore(res);
  try {
    const id = String(req.params.id);
    if (!validId(id) || !["GET", "HEAD"].includes(req.method) || Object.keys(req.query).some(k => k !== "playback")) { fail(res, 404); return; }
    purgeGrants(Date.now());
    let grant: Grant | undefined;
    if (req.query.playback !== undefined) {
      grant = grantFor(playbacks, req.query.playback, id);
      if (!grant) { fail(res, 401); return; }
      // Headerless media loads use the bound session. Explicit credentials must
      // represent that very same session, never another signed-in member/admin.
      if (["authorization", "x-community-token", "x-rauh-admin-token"].some(name => req.headers[name] !== undefined)) {
        try {
          const incoming = await authorize(req, res);
          if (!sameCredential(incoming.headers, grant.headers)) { fail(res, 401); return; }
        } catch { fail(res, 401); return; }
      }
    }
    let auth: PrivateAudioAuthorization;
    try { auth = await authorize(req, res, grant?.headers); } catch { fail(res, 401); return; }
    const source = await resolveSource(id);
    if (!source) { fail(res, 404); return; }
    const expiresAt = Math.min(grant?.expiresAt ?? Date.now() + PRIVATE_AUDIO_PLAYBACK_MS, auth.expiresAt ?? Infinity);
    if (expiresAt <= Date.now()) { fail(res, 401); return; }
    const range = req.headers.range;
    if (range !== undefined && (typeof range !== "string" || !/^bytes=(?:\d{1,16}-\d{0,16}|-\d{1,16})$/.test(range))) { fail(res, 416); return; }
    const controller = new AbortController();
    const abort = () => { if (!res.writableFinished) controller.abort(); };
    // Even an already-open response cannot outlive its absolute lease/session bound.
    const deadline = setTimeout(() => { controller.abort(); res.destroy(); }, expiresAt - Date.now());
    deadline.unref?.();
    res.once("close", abort);
    try {
      const opened = await openPrivateAudioSource(source, { range, head: req.method === "HEAD", signal: controller.signal });
      if (controller.signal.aborted || expiresAt <= Date.now()) { opened.body?.destroy(); fail(res, 401); return; }
      res.status(opened.status);
      for (const [name, value] of Object.entries(opened.headers)) res.setHeader(name, value);
      if (req.method === "HEAD" || !opened.body) { opened.body?.destroy(); res.end(); }
      else await pipeline(opened.body, res, { signal: controller.signal });
    } finally { clearTimeout(deadline); res.off("close", abort); controller.abort(); }
  } catch { fail(res, 502); }
};

/** Register before static/SPA fallbacks. HEAD is supported only for media, not entry. */
export function registerPrivateAudioRoutes(app: Express): void {
  app.get("/api/private-audio/:id/ticket", privateAudioTicketHandler);
  app.get("/api/private-audio/:id/playback", privateAudioPlaybackHandler);
  app.head("/api/private-audio/:id", privateAudioStreamHandler);
  app.get("/api/private-audio/:id", privateAudioStreamHandler);
}
