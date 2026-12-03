import { randomBytes, scrypt, scryptSync, timingSafeEqual } from "node:crypto";

const CURRENT_N = 32768;
const SALT = /^[a-f0-9]{32}$/;
const DIGEST = /^[a-f0-9]{64}$/;
function parseHash(stored?: string): { salt: string; digest: string; N: number } | null {
  if (typeof stored !== "string") return null;
  const parts = stored.split("$");
  // Existing salted scrypt hashes remain valid; plaintext is never an authentication format.
  if (parts.length === 3 && parts[0] === "scrypt" && SALT.test(parts[1]) && DIGEST.test(parts[2])) {
    return { salt: parts[1], digest: parts[2], N: 16384 };
  }
  if (parts.length === 6 && parts[0] === "scrypt" && parts[1] === String(CURRENT_N) && parts[2] === "8" && parts[3] === "1" && SALT.test(parts[4]) && DIGEST.test(parts[5])) {
    return { salt: parts[4], digest: parts[5], N: CURRENT_N };
  }
  return null;
}
export function isCommunityPasswordHash(value: unknown): value is string {
  return typeof value === "string" && parseHash(value) !== null;
}
function derive(password: string, salt: string, N: number): Promise<Buffer> {
  return new Promise((resolve, reject) => scrypt(password, salt, 32, { N, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (error, key) => {
    if (error) reject(new Error("Passwortverarbeitung nicht verfügbar."));
    else resolve(key);
  }));
}
export function hashCommunityPassword(password: string): string {
  if (typeof password !== "string" || password.length < 1 || password.length > 255) throw new Error("Ungültige Passwortlänge.");
  const salt = randomBytes(16).toString("hex");
  // Preserve the existing helper contract; write callers are authenticated. Login verification stays async.
  const digest = scryptSync(password, salt, 32, { N: CURRENT_N, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return `scrypt$${CURRENT_N}$8$1$${salt}$${digest.toString("hex")}`;
}
export async function verifyCommunityPassword(password: string, stored?: string): Promise<boolean> {
  if (typeof password !== "string" || password.length < 1 || password.length > 255) return false;
  const parsed = parseHash(stored);
  // Missing, malformed and legacy plaintext accounts perform work but always fail closed.
  const key = await derive(password, parsed?.salt ?? "community-dummy-v2", parsed?.N ?? CURRENT_N);
  const expected = parsed ? Buffer.from(parsed.digest, "hex") : Buffer.alloc(32);
  return timingSafeEqual(key, expected) && parsed !== null;
}
