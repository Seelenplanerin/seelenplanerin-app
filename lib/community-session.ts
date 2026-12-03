import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { getApiBaseUrl } from "@/constants/oauth";

export const COMMUNITY_TOKEN_KEY = "seelenplanerin_community_token_v1";
export interface CommunitySessionUser {
  id: number;
  email: string;
  name: string;
  isActive: number;
  mustChangePassword: boolean;
}
const listeners = new Set<() => void>();
export function subscribeCommunitySession(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
// Legacy user/password storage remains untouched. It is never read for authorization.
export async function getCommunityToken(): Promise<string | null> {
  return Platform.OS === "web" ? AsyncStorage.getItem(COMMUNITY_TOKEN_KEY) : SecureStore.getItemAsync(COMMUNITY_TOKEN_KEY);
}
export async function setCommunityToken(token: string): Promise<void> {
  if (!token || token.length > 4096) throw new Error("Ungültige Sitzungsbestätigung.");
  if (Platform.OS === "web") await AsyncStorage.setItem(COMMUNITY_TOKEN_KEY, token);
  else await SecureStore.setItemAsync(COMMUNITY_TOKEN_KEY, token);
}
export async function clearCommunitySession(): Promise<void> {
  if (Platform.OS === "web") await AsyncStorage.removeItem(COMMUNITY_TOKEN_KEY);
  else await SecureStore.deleteItemAsync(COMMUNITY_TOKEN_KEY);
  listeners.forEach(listener => listener());
}
export async function communityRequest<T>(procedure: string, input?: Record<string, unknown>, mutation = false): Promise<T> {
  const { authenticatedFetch } = await import("./community-auth-fetch");
  const query = !mutation && input ? `?input=${encodeURIComponent(JSON.stringify({ json: input }))}` : "";
  const response = await authenticatedFetch(`${getApiBaseUrl()}/api/trpc/${procedure}${query}`, {
    method: mutation ? "POST" : "GET",
    headers: mutation ? { "Content-Type": "application/json" } : undefined,
    ...(mutation ? { body: JSON.stringify({ json: input ?? {} }) } : {}),
  });
  const payload = await response.json();
  if (!response.ok || payload.error) {
    if ([401, 403].includes(response.status) && ["communityUsers.me", "meditations.list", "meditations.premiumMedia"].includes(procedure)) await clearCommunitySession();
    throw new Error(payload.error?.json?.message || payload.error?.message || "Keine Serverbestätigung. Bitte versuche es erneut.");
  }
  const result = payload.result?.data?.json ?? payload.result?.data;
  if (result === undefined) throw new Error("Keine gültige Serverbestätigung.");
  return result as T;
}
export async function getCommunityMe(): Promise<CommunitySessionUser> {
  const token = await getCommunityToken();
  if (!token) throw new Error("Bitte melde dich in der Community an.");
  const user = await communityRequest<CommunitySessionUser>("communityUsers.me");
  if (token !== await getCommunityToken()) throw new Error("Die Sitzung wurde inzwischen beendet oder geändert.");
  return user;
}
export async function loginCommunity(email: string, password: string): Promise<CommunitySessionUser> {
  const result = await communityRequest<{ success: boolean; token?: string; user?: CommunitySessionUser; error?: string }>("communityUsers.login", { email: email.trim().toLowerCase(), password }, true);
  if (!result.success || !result.token || !result.user) throw new Error(result.error || "Anmeldung nicht möglich. Bitte prüfe deine Zugangsdaten.");
  await setCommunityToken(result.token);
  // Authorization always comes from the server, not the presence of a storage key.
  return getCommunityMe();
}
export async function logoutCommunity(): Promise<void> {
  try { await communityRequest("communityUsers.logout", {}, true); }
  finally { await clearCommunitySession(); }
}
