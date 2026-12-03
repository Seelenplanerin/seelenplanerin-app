import { lookup } from "node:dns/promises";
import https from "node:https";
import net from "node:net";

function publicAddress(address: string): boolean {
  if (net.isIPv4(address)) {
    const [a, b, c] = address.split(".").map(Number);
    return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && (b === 168 || b === 0 || b === 2)) || (a === 100 && b >= 64 && b <= 127) || (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) || (a === 203 && b === 0 && c === 113));
  }
  // Conservative IPv4-only transport also excludes mapped IPv4 and all local IPv6 ranges.
  return false;
}
export function approvedAttachmentUrl(value: unknown, extraOrigins = process.env.SEELENJOURNAL_ATTACHMENT_ORIGINS || ""): URL | null {
  if (typeof value !== "string" || value.length > 8192) return null;
  try {
    const url = new URL(value);
    const origins = new Set(["https://res.cloudinary.com", "https://files.manuscdn.com", ...extraOrigins.split(",").map(v => v.trim()).filter(Boolean)]);
    if (url.protocol !== "https:" || url.username || url.password || url.hash || url.port || net.isIP(url.hostname) || !origins.has(url.origin)) return null;
    return url;
  } catch { return null; }
}
/** Exact HTTPS origin allowlist, pinned public DNS, no redirects, bounded bytes and timeout. */
export async function fetchApprovedAttachment(value: string, maxBytes = 12 * 1024 * 1024, extraOrigins?: string): Promise<Buffer> {
  const url = approvedAttachmentUrl(value, extraOrigins);
  if (!url) throw new Error("Dateiursprung nicht freigegeben");
  const addresses = await lookup(url.hostname, { all: true, family: 4 });
  if (!addresses.length || addresses.some(item => !publicAddress(item.address))) throw new Error("Dateiursprung nicht erlaubt");
  const pinned = addresses[0];
  return new Promise((resolve, reject) => {
    const request = https.get(url.href, { family: 4, lookup: (_host, _options, callback: any) => callback(null, pinned.address, pinned.family) }, response => {
      if (response.statusCode !== 200 || Number(response.headers["content-length"] || 0) > maxBytes) { response.resume(); request.destroy(new Error("Datei nicht verfügbar")); return; }
      const chunks: Buffer[] = []; let size = 0;
      response.on("data", (chunk: Buffer) => { size += chunk.length; if (size > maxBytes) request.destroy(new Error("Datei zu groß")); else chunks.push(chunk); });
      response.on("error", reject);
      response.on("end", () => resolve(Buffer.concat(chunks)));
    });
    const timer = setTimeout(() => request.destroy(new Error("Dateizeitüberschreitung")), 15000);
    request.on("close", () => clearTimeout(timer));
    request.on("error", reject);
  });
}
