import * as Linking from "expo-linking";
import * as ReactNative from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

// Extract scheme from bundle ID (last segment timestamp, prefixed with "manus")
// e.g., "space.manus.my.app.t20240115103045" -> "manus20240115103045"
const bundleId = "space.manus.seelenplanerin.app.t20260225100439";
const timestamp = bundleId.split(".").pop()?.replace(/^t/, "") ?? "";
const schemeFromBundleId = `manus${timestamp}`;

const env = {
  portal: process.env.EXPO_PUBLIC_OAUTH_PORTAL_URL ?? "",
  server: process.env.EXPO_PUBLIC_OAUTH_SERVER_URL ?? "",
  appId: process.env.EXPO_PUBLIC_APP_ID ?? "",
  ownerId: process.env.EXPO_PUBLIC_OWNER_OPEN_ID ?? "",
  ownerName: process.env.EXPO_PUBLIC_OWNER_NAME ?? "",
  apiBaseUrl: process.env.EXPO_PUBLIC_API_BASE_URL ?? "",
  deepLinkScheme: schemeFromBundleId,
};

export const OAUTH_PORTAL_URL = env.portal;
export const OAUTH_SERVER_URL = env.server;
export const APP_ID = env.appId;
export const OWNER_OPEN_ID = env.ownerId;
export const OWNER_NAME = env.ownerName;
export const API_BASE_URL = env.apiBaseUrl;

// Eigene, direkt datenbankverbundene Produktions-API auf Render.
const PRODUCTION_API_URL = "https://www.app.dieseelenplanerin.de";

/**
 * Get the API base URL, deriving from current hostname if not set.
 * Metro runs on 8081, API server runs on 3000.
 * URL pattern: https://PORT-sandboxid.region.domain
 */
export function getApiBaseUrl(): string {
  // On web, check if we're running on a deployed host (e.g. Render)
  // In that case, the API is served from the same origin, so use relative URLs
  if (ReactNative.Platform.OS === "web" && typeof window !== "undefined" && window.location) {
    const { protocol, hostname } = window.location;

    // Veröffentlichte Render-Webseiten nutzen die API am selben Ursprung.
    if (hostname === "www.app.dieseelenplanerin.de" || hostname.endsWith("onrender.com")) {
      return "";
    }

    // Andere veröffentlichte Hosts bedienen die API am selben Ursprung.
    if (!hostname.includes("manus.computer")) {
      return "";
    }

    // On Manus sandbox: derive API URL by replacing port 8081 with 3000
    const apiHostname = hostname.replace(/^8081-/, "3000-");
    if (apiHostname !== hostname) {
      return `${protocol}//${apiHostname}`;
    }
    if (API_BASE_URL) return API_BASE_URL.replace(/\/$/, "");
  }

  // Native: Die eigene direkt angebundene Produktions-API verwenden.
  // (The sandbox EXPO_PUBLIC_API_BASE_URL is not accessible from user devices)
  if (ReactNative.Platform.OS !== "web") {
    return PRODUCTION_API_URL;
  }

  // Fallback to empty (will use relative URL)
  return "";
}

export const SESSION_TOKEN_KEY = "app_session_token";
export const USER_INFO_KEY = "manus-runtime-user-info";

const encodeState = (value: string) => {
  if (typeof globalThis.btoa === "function") {
    return globalThis.btoa(value);
  }
  const BufferImpl = (globalThis as Record<string, any>).Buffer;
  if (BufferImpl) {
    return BufferImpl.from(value, "utf-8").toString("base64");
  }
  return value;
};

/**
 * Get the redirect URI for OAuth callback.
 * - Web: uses API server callback endpoint
 * - Native: uses deep link scheme
 */
export const getRedirectUri = () => {
  if (ReactNative.Platform.OS === "web") {
    return `${getApiBaseUrl()}/api/oauth/callback`;
  } else {
    return Linking.createURL("/oauth/callback", {
      scheme: env.deepLinkScheme,
    });
  }
};

export const OAUTH_PENDING_KEY = "oauth_pending_login_v2";
export const getLoginUrl = async () => {
  const platform = ReactNative.Platform.OS === "web" ? "web" : "native";
  let redirectUri = getRedirectUri();
  const base = getApiBaseUrl();
  if (platform === "web") redirectUri = new URL(redirectUri, base || window.location.origin).toString();
  const response = await fetch(`${base}/api/oauth/start`, {
    method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ redirectUri, platform }),
  });
  const data = await response.json();
  if (!response.ok || typeof data.loginUrl !== "string" || typeof data.state !== "string") throw new Error("Sicherer Anmeldestart fehlgeschlagen");
  if (platform === "native") {
    if (typeof data.verifier !== "string") throw new Error("Sicherer Anmeldestart fehlgeschlagen");
    await AsyncStorage.setItem(OAUTH_PENDING_KEY, JSON.stringify({ state: data.state, verifier: data.verifier, expires: Date.now() + 10 * 60000 }));
  }
  return data.loginUrl as string;
};
/**
 * Start OAuth login flow.
 *
 * On native platforms (iOS/Android), open the system browser directly so
 * the OAuth callback returns via deep link to the app.
 *
 * On web, this simply redirects to the login URL.
 *
 * @returns Always null, the callback is handled via deep link.
 */
export async function startOAuthLogin(): Promise<string | null> {
  const loginUrl = await getLoginUrl();

  if (ReactNative.Platform.OS === "web") {
    // On web, just redirect
    if (typeof window !== "undefined") {
      window.location.href = loginUrl;
    }
    return null;
  }

  const supported = await Linking.canOpenURL(loginUrl);
  if (!supported) {
    console.warn("[OAuth] Cannot open login URL: URL scheme not supported");
    // 可考虑抛出错误或返回错误状态，让调用方处理
    return null;
  }

  try {
    await Linking.openURL(loginUrl);
  } catch (error) {
    console.error("[OAuth] Failed to open login URL:", error);
    // 可考虑抛出错误让调用方处理
  }

  // The OAuth callback will reopen the app via deep link.
  return null;
}
