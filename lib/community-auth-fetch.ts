import { getApiBaseUrl } from "../constants/oauth";
import { getCommunityToken } from "./community-session";
import { getRauhAdminToken } from "./raunaechte-admin-api";
import { getSessionToken } from "./_core/auth";

let originalFetch: typeof globalThis.fetch | undefined;
export function isOwnedApiRequest(input: RequestInfo | URL): boolean {
  try {
    const base = getApiBaseUrl();
    const origin = base || (typeof location !== "undefined" ? location.origin : "");
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, origin);
    return url.origin === new URL(origin).origin && url.pathname.startsWith("/api/");
  } catch { return false; }
}
export async function communityAuthHeaders(existing?: HeadersInit): Promise<Headers> {
  const headers = new Headers(existing);
  const [community, oauth] = await Promise.all([getCommunityToken(), getSessionToken()]);
  const admin = getRauhAdminToken();
  if (!headers.has("Authorization")) {
    const bearer = admin || oauth || community;
    if (bearer) headers.set("Authorization", `Bearer ${bearer}`);
  }
  if (community) headers.set("X-Community-Token", community);
  if (admin) headers.set("X-Rauh-Admin-Token", admin);
  return headers;
}
export async function authenticatedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const transport = originalFetch || globalThis.fetch;
  if (!isOwnedApiRequest(input)) return transport(input, init);
  const requestHeaders = typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined;
  const headers = await communityAuthHeaders(init?.headers || requestHeaders);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    // Community/Admin bearer calls never rely on cookies. Preserve the separate legacy OAuth flow.
    const credentials = headers.has("X-Community-Token") || headers.has("X-Rauh-Admin-Token") ? "omit" : init?.credentials || "include";
    return await transport(input, { ...init, headers, credentials, cache: "no-store", redirect: "error", signal: init?.signal || controller.signal });
  } finally { clearTimeout(timer); }
}
/** Install once from the root tRPC module so legacy admin fetch callers need no UI changes. */
export function installAuthenticatedApiFetch(): void {
  if (originalFetch) return;
  originalFetch = globalThis.fetch.bind(globalThis);
  globalThis.fetch = authenticatedFetch as typeof fetch;
}
