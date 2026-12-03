import { request } from "node:https";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { constants } from "node:fs";
import { open, readFile, realpath } from "node:fs/promises";
import path from "node:path";
import type { Readable } from "node:stream";

export type AudioSource = { id: string; origin: string };
export type OpenAudioOptions = { range?: string; head: boolean; signal: AbortSignal };
export type OpenAudio = { status: number; headers: Record<string, string>; body?: Readable };
const MIME: Record<string, string> = { ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".mp4": "audio/mp4", ".wav": "audio/wav", ".ogg": "audio/ogg", ".aac": "audio/aac" };
const ORIGIN_HOSTS = new Set(["files.manuscdn.com", "res.cloudinary.com"]);

/** Conservative IPv4-only transport: no local, metadata, reserved or IPv4-mapped IPv6 destinations. */
export function isPublicAudioAddress(ip: string): boolean {
  if (isIP(ip) !== 4) return false;
  const [a, b, c] = ip.split(".").map(Number);
  return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && (b === 168 || b === 0 || (b === 2))) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113));
}
export function checkedAudioOrigin(value: string): URL {
  // Validate raw paths before WHATWG URL normalization can erase traversal components.
  if (value.length > 4096 || /[\\\s\u0000-\u001f]/.test(value) || /%(?:2e|2f|5c|00|25)/i.test(value) || /(?:^|\/)\.\.?(?:\/|$)/.test(value)) throw new Error("Invalid origin");
  const url = new URL(value);
  if (url.protocol !== "https:" || !ORIGIN_HOSTS.has(url.hostname) || url.username || url.password || url.hash || (url.port && url.port !== "443") || !MIME[path.extname(url.pathname).toLowerCase()]) throw new Error("Invalid origin");
  return url;
}
export function audioByteRange(range: string | undefined, size: number): { start: number; end: number } | null {
  if (!range) return null;
  const match = /^bytes=(\d{1,16})?-(\d{1,16})?$/.exec(range);
  if (!match || (!match[1] && !match[2])) throw new Error("Invalid range");
  const suffix = !match[1];
  const start = suffix ? Math.max(0, size - Number(match[2])) : Number(match[1]);
  const end = suffix || !match[2] ? size - 1 : Math.min(Number(match[2]), size - 1);
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= size || end < start) throw new Error("Invalid range");
  return { start, end };
}
function unsatisfiable(size: number): OpenAudio {
  return { status: 416, headers: { "Content-Range": `bytes */${size}`, "Accept-Ranges": "bytes", "Content-Length": "0" } };
}
async function openLocal(id: string, options: OpenAudioOptions): Promise<OpenAudio | null> {
  const configuredRoot = process.env.PRIVATE_AUDIO_ROOT;
  if (!configuredRoot) return null;
  if (!path.isAbsolute(configuredRoot)) throw new Error("Private root must be absolute");
  const root = await realpath(configuredRoot);
  // No web/public/build tree can ever be used as the private backing store.
  const appRoot = await realpath(process.cwd());
  if (root === appRoot || root.startsWith(appRoot + path.sep)) throw new Error("Private root must be outside application tree");
  const manifest = JSON.parse(await readFile(path.join(root, "manifest.json"), "utf8")) as Record<string, unknown>;
  const file = Object.prototype.hasOwnProperty.call(manifest, id) ? manifest[id] : undefined;
  if (file === undefined) {
    if (process.env.PRIVATE_AUDIO_REQUIRE_LOCAL === "1") throw new Error("Private audio not migrated");
    return null;
  }
  if (typeof file !== "string" || !/^[a-f0-9]{64}\.(?:mp3|m4a|mp4|wav|ogg|aac)$/.test(file)) throw new Error("Invalid manifest");
  const handle = await open(path.join(root, file), constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = await handle.stat();
    if (!stat.isFile()) throw new Error("Not a file");
    let range: ReturnType<typeof audioByteRange>;
    try { range = audioByteRange(options.range, stat.size); } catch { await handle.close(); return unsatisfiable(stat.size); }
    const headers: Record<string, string> = { "Content-Type": MIME[path.extname(file)], "Accept-Ranges": "bytes", "Content-Length": String(range ? range.end - range.start + 1 : stat.size) };
    if (range) headers["Content-Range"] = `bytes ${range.start}-${range.end}/${stat.size}`;
    if (options.head) { await handle.close(); return { status: range ? 206 : 200, headers }; }
    return { status: range ? 206 : 200, headers, body: handle.createReadStream({ ...(range ?? {}), autoClose: true, signal: options.signal }) };
  } catch (error) { await handle.close(); throw error; }
}
async function openOrigin(origin: string, options: OpenAudioOptions): Promise<OpenAudio> {
  const url = checkedAudioOrigin(origin);
  const addresses = await lookup(url.hostname, { all: true, family: 4 });
  if (!addresses.length || addresses.some(a => !isPublicAudioAddress(a.address))) throw new Error("Unsafe destination");
  const pinned = addresses[0];
  return new Promise((resolve, reject) => {
    const upstream = request(url.href, {
      method: options.head ? "HEAD" : "GET", signal: options.signal,
      // Pin the validated resolution for this exact TLS request; no second DNS lookup/rebinding.
      lookup: ((_host: string, _options: unknown, callback: (error: Error | null, address: string, family: number) => void) => callback(null, pinned.address, 4)) as never,
      headers: { "Accept-Encoding": "identity", ...(options.range ? { Range: options.range } : {}) },
    }, response => {
      const status = response.statusCode ?? 502;
      if (![200, 206, 416].includes(status)) { response.destroy(); reject(new Error("Upstream unavailable")); return; }
      const headers: Record<string, string> = { "Accept-Ranges": "bytes" };
      const type = response.headers["content-type"]?.split(";")[0].trim().toLowerCase();
      if (status !== 416 && type && !/^audio\/[a-z0-9.+-]+$/.test(type) && type !== "application/octet-stream") { response.destroy(); reject(new Error("Invalid media")); return; }
      headers["Content-Type"] = type?.startsWith("audio/") ? type : MIME[path.extname(url.pathname).toLowerCase()];
      const length = response.headers["content-length"];
      if (typeof length === "string" && /^\d{1,16}$/.test(length)) headers["Content-Length"] = length;
      const contentRange = response.headers["content-range"];
      if (typeof contentRange === "string" && /^bytes (?:\d+-\d+|\*)\/\d+$/.test(contentRange)) headers["Content-Range"] = contentRange;
      if (status === 206 && !headers["Content-Range"]) { response.destroy(); reject(new Error("Invalid partial response")); return; }
      // Never forward Location, cookies, origin validators, provider headers or an error response body.
      if (options.head || status === 416) {
        response.destroy();
        if (status === 416) headers["Content-Length"] = "0";
        resolve({ status, headers });
      } else resolve({ status, headers, body: response });
    });
    upstream.setTimeout(30_000, () => upstream.destroy(new Error("Audio timeout")));
    upstream.once("error", reject);
    upstream.end();
  });
}
export async function openPrivateAudioSource(source: AudioSource, options: OpenAudioOptions): Promise<OpenAudio> {
  const local = await openLocal(source.id, options);
  if (local) return local;
  if (process.env.PRIVATE_AUDIO_REQUIRE_LOCAL === "1") throw new Error("Private storage required");
  return openOrigin(source.origin, options);
}
