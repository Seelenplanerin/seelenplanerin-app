import { getApiBaseUrl } from "../constants/oauth";
import { authenticatedFetch } from "./community-auth-fetch";
import { getCommunityMe, getCommunityToken } from "./community-session";

const REFERENCE = /^\/api\/private-audio\/(?:mantra|[1-9]\d{0,9})$/;
const MAX_PLAYBACK_MS = 2 * 60 * 60_000;
export type PreparedCommunityAudio = { uri: string; expiresAt?: number; checkSession: () => Promise<void> };
export function privateAudioReference(value: unknown): string {
  if (typeof value !== "string" || !REFERENCE.test(value)) throw new Error("Ungültige private Audio-Referenz.");
  return value;
}
export function communityAudioReference(row: { audioUrl: string; isPremium: number }): string {
  return row.isPremium === 1 ? privateAudioReference(row.audioUrl) : row.audioUrl;
}
/** Entry tickets and playback leases stay in memory only. A lease is never silently renewed. */
export async function prepareCommunityAudio(reference: string): Promise<PreparedCommunityAudio> {
  const token = await getCommunityToken();
  if (!token) throw new Error("Bitte erneut anmelden.");
  const checkSession = async () => {
    if (token !== await getCommunityToken()) throw new Error("Bitte erneut anmelden.");
    const me = await getCommunityMe();
    if (me.isActive !== 1 || token !== await getCommunityToken()) throw new Error("Bitte erneut anmelden.");
  };
  await checkSession();
  if (!reference.startsWith("/api/private-audio/")) {
    const url = new URL(reference);
    if (url.protocol !== "https:" || url.username || url.password) throw new Error("Ungültige Audio-Adresse.");
    return { uri: reference, checkSession };
  }
  privateAudioReference(reference);
  const response = await authenticatedFetch(`${getApiBaseUrl()}${reference}/ticket`, { method: "GET" });
  if (!response.ok) throw new Error("Audio ist nicht verfügbar.");
  const ticket = await response.json();
  const expectedEntry = new RegExp(`^${reference}/playback\\?ticket=[A-Za-z0-9_-]{43}$`);
  if (!ticket || typeof ticket.url !== "string" || !expectedEntry.test(ticket.url) || !Number.isFinite(ticket.expiresAt) || ticket.expiresAt <= Date.now() || ticket.expiresAt > Date.now() + 65_000 || token !== await getCommunityToken()) throw new Error("Keine gültige Audio-Freigabe.");
  const startedAt = Date.now();
  // The exchange also requires the SAME live credential; the entry URL alone grants no media access.
  const exchange = await authenticatedFetch(`${getApiBaseUrl()}${ticket.url}`, { method: "GET" });
  if (!exchange.ok) throw new Error("Audio ist nicht verfügbar.");
  const playback = await exchange.json();
  const expectedPlayback = new RegExp(`^${reference}\\?playback=[A-Za-z0-9_-]{43}$`);
  if (!playback || typeof playback.url !== "string" || !expectedPlayback.test(playback.url) || !Number.isFinite(playback.expiresAt) || playback.expiresAt <= Date.now() || playback.expiresAt > Date.now() + MAX_PLAYBACK_MS + 5_000 || token !== await getCommunityToken()) throw new Error("Keine gültige Audio-Freigabe.");
  return { uri: `${getApiBaseUrl()}${playback.url}`, expiresAt: Math.min(playback.expiresAt, startedAt + MAX_PLAYBACK_MS), checkSession };
}
