import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, resolve, sep } from "node:path";

// One route inventory for Expo and the preview server; never infer access from href:null.
const policy = JSON.parse(readFileSync(new URL("../shared/route-policy.json", import.meta.url), "utf8"));
const root = resolve(process.cwd(), "web-dist");
const port = Number(process.env.EXPO_PORT || 8081);
const contentTypes = {
  ".css": "text/css; charset=utf-8", ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon", ".jpeg": "image/jpeg", ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".mp4": "video/mp4",
  ".aac": "audio/aac", ".wav": "audio/wav", ".ogg": "audio/ogg",
  ".png": "image/png", ".svg": "image/svg+xml", ".webp": "image/webp",
  ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf",
  ".wasm": "application/wasm", ".txt": "text/plain; charset=utf-8",
};

function normalizeRoutePath(pathname) {
  const segments = pathname.split("/").filter(Boolean).filter(segment => !/^\([^/]+\)$/.test(segment));
  return ("/" + segments.join("/")).replace(/\.html$/, "").replace(/\/index$/, "") || "/";
}
function isAllowedRoute(pathname) {
  if (policy.allowedExact.includes(pathname)) return true;
  return policy.allowedDynamic.some(template => {
    const expected = template.split("/"); const actual = pathname.split("/");
    return expected.length === actual.length && expected.every((segment, i) =>
      /^\[[^/]+\]$/.test(segment) ? !!actual[i] : segment === actual[i]);
  });
}
function isHiddenRoute(pathname) {
  return policy.hiddenRoots.some(prefix => pathname === prefix || pathname.startsWith(prefix + "/"));
}
function isFile(file) { return existsSync(file) && statSync(file).isFile(); }
function resolveAsset(pathname) {
  const candidate = resolve(root, "." + pathname);
  if (candidate !== root && !candidate.startsWith(root + sep)) return null;
  if (isFile(candidate)) return candidate;
  if (!extname(candidate) && isFile(candidate + ".html")) return candidate + ".html";
  if (isFile(join(candidate, "index.html"))) return join(candidate, "index.html");
  return null;
}
function reply(request, response, status, text) {
  response.writeHead(status, { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" });
  response.end(request.method === "HEAD" ? undefined : text);
}
function redirectHome(request, response) {
  if (!isFile(join(root, "index.html"))) {
    reply(request, response, 503, "Die Vorschau wird gerade vorbereitet. Bitte gleich neu laden.");
    return;
  }
  response.writeHead(302, { "Location": policy.home, "Cache-Control": "no-store", "Content-Length": "0" });
  response.end();
}

const server = createServer((request, response) => {
  try {
    if (!existsSync(root)) { reply(request, response, 503, "Web-Vorschau wurde noch nicht exportiert."); return; }
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.setHeader("Allow", "GET, HEAD"); reply(request, response, 405, "Methode nicht erlaubt."); return;
    }
    let pathname;
    try { pathname = decodeURIComponent(new URL(request.url || "/", "http://localhost").pathname); }
    catch { reply(request, response, 400, "Ungültiger Pfad."); return; }
    if (pathname.includes("\\") || pathname.includes("\0") || pathname.split("/").some(segment => segment === "." || segment === "..")) {
      reply(request, response, 400, "Ungültiger Pfad."); return;
    }
    const route = normalizeRoutePath(pathname);
    const allowed = isAllowedRoute(route);
    const assetRequest = !pathname.endsWith(".html") && ((extname(pathname) in contentTypes) || /^\/(assets|_expo)\//.test(pathname));
    if (isHiddenRoute(route) || (!allowed && !assetRequest)) { redirectHome(request, response); return; }

    // Missing assets MUST NOT receive the HTML fallback (module MIME/audio decode errors).
    let filePath = resolveAsset(pathname);
    if (!filePath && !allowed) { reply(request, response, 404, "Datei nicht gefunden."); return; }
    if (!filePath) filePath = join(root, "index.html");
    if (!isFile(filePath)) { reply(request, response, 503, "Die Vorschau wird gerade vorbereitet. Bitte gleich neu laden."); return; }
    const size = statSync(filePath).size;
    const headers = { "Cache-Control": "no-store", "Content-Type": contentTypes[extname(filePath)] || "application/octet-stream", "Accept-Ranges": "bytes", "X-Content-Type-Options": "nosniff" };
    let start = 0; let end = size - 1; let status = 200;
    // Single byte ranges, including suffix/open-ended ranges, are needed by mobile audio.
    if (request.headers.range && request.method !== "HEAD") {
      const match = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range);
      if (match && (match[1] || match[2])) {
        if (!match[1]) { start = Math.max(0, size - Number(match[2])); }
        else { start = Number(match[1]); if (match[2]) end = Math.min(Number(match[2]), end); }
      }
      if (!match || (!match[1] && !match[2]) || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= size || end < start) {
        response.writeHead(416, { ...headers, "Content-Range": `bytes */${size}`, "Content-Length": "0" }); response.end(); return;
      }
      status = 206; headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
    }
    response.writeHead(status, { ...headers, "Content-Length": String(size === 0 ? 0 : end - start + 1) });
    if (request.method === "HEAD" || size === 0) { response.end(); return; }
    const stream = createReadStream(filePath, { start, end });
    stream.on("error", error => { console.error("[dev-preview] Datei:", error.message); response.destroy(); });
    response.on("close", () => stream.destroy());
    stream.pipe(response);
  } catch (error) {
    console.error("[dev-preview] Fehler:", error);
    if (!response.headersSent) reply(request, response, 500, "Vorschau konnte nicht geladen werden.");
    else response.destroy();
  }
});
server.listen(port, () => { console.log(`[dev-preview] Statische App-Vorschau läuft auf Port ${server.address().port}`); });
