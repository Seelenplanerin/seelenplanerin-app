import "dotenv/config";
import express from "express";
import { createServer } from "http";
import net from "net";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { appRouter } from "../routers";
import { createContext } from "./context";
import multer from "multer";
import { storagePut } from "../storage";
import { issueAudioUploadGrant } from "../security-rest-upload";
import seelenjournalRoutes from "../seelenjournal-routes";
import { startDailyPushCron, sendDailyImpulsPush } from "../daily-push";
import { sendPortaltagPush, isPortaltag } from "../portaltage";
import { registerRauhnaechteAccessRoutes } from "../rauhnaechte-access";
import { registerRauhAdminAuth } from "../rauhnaechte-admin-auth";
import { registerPrivateAudioRoutes } from "../private-audio";
import { restCors, restSecurityGate } from "../security-rest-policy";
import { isWebAssetPath, webRoutePolicy } from "../web-route-policy";

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.listen(port, () => server.close(() => resolve(true)));
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

// Resolve the web dist path correctly in both dev and production:
// web-dist/ contains the Expo web export (static HTML/CSS/JS)
// dist/ contains the server bundle (index.js from esbuild)
// This separation prevents esbuild from interfering with the web build.
function getWebDistPath(): string {
  // Primary: web-dist folder (separated from server dist)
  const cwdWebDist = path.join(process.cwd(), "web-dist");
  if (fs.existsSync(cwdWebDist)) return cwdWebDist;
  // Fallback: dist folder (contains both server bundle + web export in Docker)
  const cwdDist = path.join(process.cwd(), "dist");
  if (fs.existsSync(path.join(cwdDist, "index.html"))) return cwdDist;
  // Last resort: check relative to __dirname
  const dirDist = path.join(__dirname, "..", "web-dist");
  if (fs.existsSync(dirDist)) return dirDist;
  return cwdDist;
}

export function createRestApp() {
  const previewOnly = process.env.SEELENPLAN_PREVIEW === "1" || process.env.NODE_ENV !== "production";
  // Migrations are deliberately never executed by application startup or HTTP.
  const app = express();
  app.set("case sensitive routing", true);
  // Only trust the documented reverse-proxy hop when explicitly configured.
  app.set("trust proxy", process.env.TRUST_PROXY_HOPS === "1" ? 1 : false);

  app.disable("x-powered-by");
  app.use(restCors);
  app.use(webRoutePolicy);
  if (previewOnly) {
    app.use("/api", (req, res, next) => {
      const procedures = req.path.startsWith("/trpc/") ? req.path.slice(6).split(",") : [];
      const safeProcedures = new Set([
        "meditations.publicList", "communityUsers.login", "communityUsers.me",
        "communityUsers.logout", "meditations.list", "meditations.premiumMedia",
      ]);
      const safeHealth = req.method === "GET" && req.path === "/health";
      const safeRead = req.method === "GET" && procedures.length > 0 && procedures.every(p => safeProcedures.has(p));
      const safeLogin = req.method === "POST" && procedures.length > 0 && procedures.every(p => ["communityUsers.login", "communityUsers.logout"].includes(p));
      const safePrivateAudio =
        (req.method === "GET" && /^\/private-audio\/(?:mantra|[1-9]\d*)(?:\/(?:ticket|playback))?$/.test(req.path)) ||
        (req.method === "HEAD" && /^\/private-audio\/(?:mantra|[1-9]\d*)$/.test(req.path));
      if (safeHealth || safeRead || safeLogin || safePrivateAudio) return next();
      res.status(403).json({ error: "In dieser unveröffentlichten Vorschau sind Datenänderungen, Versand und Verwaltung deaktiviert." });
    });
    console.log("[preview] Read-only: migrations, writes, email and push disabled.");
  }

  app.use((req, res, next) => {
    if (/^\/api(?:\/|$)/i.test(req.path)) return restSecurityGate(req, res, next);
    next();
  });
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ limit: "1mb", extended: false }));

  registerPrivateAudioRoutes(app);
  registerOAuthRoutes(app);
  registerRauhnaechteAccessRoutes(app);
  registerRauhAdminAuth(app);

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.get("/healthz", (_req, res) => {
    res.json({ ok: true });
  });

  app.get("/api/readiness", async (_req, res) => {
    try {
      const { getPushRegistrationStats } = await import("../db");
      await getPushRegistrationStats();
      res.json({ ok: true, database: "connected", mode: "render-direct-api" });
    } catch {
      res.status(503).json({ ok: false, database: "unavailable" });
    }
  });

  // Redirect /api/ to /api/app/ so the published domain root works
  app.get("/api", (_req, res) => {
    res.redirect("/api/app/");
  });
  app.get("/api/", (_req, res) => {
    res.redirect("/api/app/");
  });

  const webDistPath = getWebDistPath();
  console.log(`[api] Web dist path: ${webDistPath} (exists: ${fs.existsSync(webDistPath)})`);

  // Serve the web app under /api/app/* so the published domain (which only proxies /api/*) can serve the full app
  if (fs.existsSync(webDistPath)) {
    // CRITICAL: Also serve static assets under /api/_expo and /api/assets
    // because the Expo-generated HTML uses absolute paths like /_expo/... and /assets/...
    // and the published domain only proxies /api/* requests
    app.use("/api/_expo", express.static(path.join(webDistPath, "_expo")));
    app.use("/api/assets", express.static(path.join(webDistPath, "assets")));
    app.get("/api/favicon.ico", (_req, res) => {
      const faviconPath = path.join(webDistPath, "favicon.ico");
      if (fs.existsSync(faviconPath)) {
        res.sendFile(faviconPath);
      } else {
        res.status(404).end();
      }
    });

    // Serve static assets under /api/app/_expo, /api/app/assets etc.
    app.use("/api/app", express.static(webDistPath));
    // Root /api/app serves index.html
    app.get("/api/app", (_req, res) => {
      res.sendFile(path.join(webDistPath, "index.html"));
    });
    // Catch-all: serve index.html for all /api/app/* routes (SPA routing)
    app.get("/api/app/*", (req, res) => {
      const reqPath = req.path.replace("/api/app", "");
      const htmlFile = path.join(webDistPath, reqPath.endsWith(".html") ? reqPath : reqPath.replace(/\/$/, "") + ".html");
      if (fs.existsSync(htmlFile)) {
        res.sendFile(htmlFile);
      } else {
        res.sendFile(path.join(webDistPath, "index.html"));
      }
    });
  }

  // Legacy open audio proxy is disabled by restSecurityGate; use authenticated private-audio routes.

  // Presigned Upload URL - Client lädt direkt zum Storage hoch (umgeht Render-Proxy-Limit)
  app.post("/api/get-upload-url", express.json(), async (req, res) => {
    try {
      const { fileName, mimeType } = req.body;
      if (typeof fileName !== "string" || !fileName || fileName.length > 255) {
        res.status(400).json({ success: false, error: "fileName fehlt" });
        return;
      }
      const randomSuffix = Math.random().toString(36).slice(2, 8);
      const safeName = (fileName || "audio.mp3").replace(/[^a-zA-Z0-9._-]/g, "_");
      const fileKey = `audio/${safeName}-${randomSuffix}`;
      const result = issueAudioUploadGrant(fileName, mimeType || "audio/mpeg");
      res.json({ success: true, ...result });
    } catch (err: any) {
      // Fail closed: the storage proxy does not provide delegated upload grants.
      res.status(503).json({ success: false, error: "Direktupload ist deaktiviert. Sicheren Serverupload verwenden." });
    }
  });

  // Confirm upload - nach dem direkten Upload wird hier die Download-URL geholt
  app.post("/api/confirm-upload", express.json(), async (req, res) => {
    try {
      const { key } = req.body;
      if (typeof key !== "string" || !/^audio\/[a-zA-Z0-9._-]+$/.test(key)) {
        res.status(400).json({ success: false, error: "key fehlt" });
        return;
      }
      const { storageGet } = await import("../storage");
      const result = await storageGet(key);
      res.json({ success: true, url: result.url, key: result.key });
    } catch (err: any) {
      console.error("Confirm upload error:");
      res.status(500).json({ success: false, error: "Anfrage fehlgeschlagen" });
    }
  });

  // Multipart-Upload-Route für große Dateien (bis 200 MB) - Fallback
  const upload = multer({ limits: { fileSize: 200 * 1024 * 1024 } });
  app.post("/api/upload-audio", upload.single("file"), async (req, res) => {
    try {
      const file = req.file;
      if (!file || !["audio/mpeg", "audio/mp4", "audio/wav", "audio/x-wav", "audio/ogg", "audio/webm"].includes(file.mimetype)) {
        res.status(400).json({ success: false, error: "Keine Datei hochgeladen" });
        return;
      }
      const randomSuffix = Math.random().toString(36).slice(2, 8);
      const safeName = (file.originalname || "audio.mp3").replace(/[^a-zA-Z0-9._-]/g, "_");
      const grant = (req as any).audioUploadGrant;
      if (grant && file.mimetype !== grant.mimeType) { res.status(400).json({ error: "Dateityp stimmt nicht mit Uploadticket überein" }); return; }
      const fileKey = grant?.key || `audio/${safeName}-${randomSuffix}`;
      const result = await storagePut(fileKey, file.buffer, file.mimetype || "audio/mpeg");
      res.json({ success: true, url: result.url, key: result.key });
    } catch (err: any) {
      console.error("Upload error:");
      res.status(500).json({ success: false, error: "Upload fehlgeschlagen" });
    }
  });


  // Historical HTTP migration/SMTP/DB-reset/diagnose/kill routes were removed.
  // restSecurityGate responds 410 to every method before imports or side effects.

  // Seelenjournal REST API (separates JWT-System)
  app.use("/api/seelenjournal", seelenjournalRoutes);

  // Web Push Subscription Endpunkt
  app.post("/api/web-push/subscribe", express.json(), async (req, res) => {
    try {
      const { subscription } = req.body;
      if (!subscription || typeof subscription.endpoint !== "string" || subscription.endpoint.length > 2048 || !subscription.keys || typeof subscription.keys.p256dh !== "string" || typeof subscription.keys.auth !== "string" || subscription.keys.p256dh.length > 256 || subscription.keys.auth.length > 128) {
        return res.status(400).json({ success: false, error: "Keine Subscription angegeben" });
      }
      let endpoint: URL;
      try { endpoint = new URL(subscription.endpoint); } catch { return res.status(400).json({ error: "Ungültige Subscription" }); }
      if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password || endpoint.port || !(endpoint.hostname === "fcm.googleapis.com" || endpoint.hostname === "updates.push.services.mozilla.com" || endpoint.hostname.endsWith(".push.apple.com"))) return res.status(400).json({ error: "Ungültiger Pushdienst" });
      const { saveWebPushSubscription } = await import("../db");
      await saveWebPushSubscription(subscription.endpoint, JSON.stringify(subscription));
      res.json({ success: true });
    } catch (error: any) {
      console.error("[WebPush] Subscribe-Fehler:");
      res.status(500).json({ success: false, error: "Anfrage fehlgeschlagen" });
    }
  });

  // Web Push: Nachricht an alle senden (nur Admin)
  app.post("/api/web-push/send", express.json(), async (req, res) => {
    try {
      const { title, body, url } = req.body;
      if (typeof title !== "string" || typeof body !== "string" || !title || !body || title.length > 200 || body.length > 2000) {
        return res.status(400).json({ success: false, error: "Titel und Text erforderlich" });
      }
      const { sendWebPushToAll } = await import("../web-push");
      const result = await sendWebPushToAll({ title, body, url: url || "https://www.app.dieseelenplanerin.de" });
      res.json({ success: true, ...result });
    } catch (error: any) {
      console.error("[WebPush] Send-Fehler:");
      res.status(500).json({ success: false, error: "Anfrage fehlgeschlagen" });
    }
  });

  // Raunächte Warteliste
  app.post("/api/raunaechte-waitlist", express.json(), async (req, res) => {
    try {
      const { email } = req.body;
      if (typeof email !== "string" || email.length > 320 || !/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(email.trim())) {
        return res.status(400).json({ success: false, error: "Ungültige E-Mail" });
      }
      const { addRaunaechteWaitlist } = await import("../db");
      await addRaunaechteWaitlist(email.toLowerCase().trim());
      // Public registration must not trigger mail or expose addresses; administrators inspect the protected list.
      res.json({ success: true });
    } catch (error: any) {
      // Duplicate email is fine
      if (error.message?.includes("Duplicate")) {
        return res.json({ success: true, message: "Bereits eingetragen" });
      }
      console.error("[Waitlist] Fehler:");
      res.status(500).json({ success: false, error: "Anfrage fehlgeschlagen" });
    }
  });

  // Web Push: Anzahl aktiver Subscriptions
  app.get("/api/web-push/count", async (_req, res) => {
    try {
      const { getWebPushSubscriptionCount } = await import("../db");
      const count = await getWebPushSubscriptionCount();
      res.json({ success: true, count });
    } catch (error: any) {
      res.status(500).json({ success: false, error: "Anfrage fehlgeschlagen" });
    }
  });

  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    }),
  );

  // Manueller Trigger für Tagesimpuls-Push (zum Testen)
  app.post("/api/send-daily-impuls", async (_req, res) => {
    try {
      await sendDailyImpulsPush();
      res.json({ success: true, message: "Tagesimpuls-Push gesendet" });
    } catch (err: any) {
      res.status(500).json({ success: false, error: "Anfrage fehlgeschlagen" });
    }
  });

  // Manueller Trigger für Portaltag-Push (zum Testen)
  app.post("/api/send-portaltag-push", async (_req, res) => {
    try {
      const heute = isPortaltag();
      if (!heute) { res.json({ success: true, isPortaltag: false, sent: false }); return; }
      await sendPortaltagPush();
      res.json({ success: true, message: "Portaltag-Push gesendet", isPortaltag: heute });
    } catch (err: any) {
      res.status(500).json({ success: false, error: "Anfrage fehlgeschlagen" });
    }
  });

  // Status-Endpoint: Nächster Portaltag
  app.get("/api/portaltage-status", (_req, res) => {
    const heute = isPortaltag();
    res.json({ success: true, isPortaltagHeute: heute });
  });

  app.use("/api", (_req, res) => res.status(404).json({ error: "API-Endpunkt nicht gefunden" }));
  // Final API 404 is registered after all API routes below.

  // Serve public assets (PWA manifest, icons, apple-touch-icon)
  const publicPath = path.join(__dirname, "..", "..", "public");
  if (fs.existsSync(publicPath)) {
    app.use(express.static(publicPath));
  }

  // Serve static web build (Expo export) - root level routes
  if (fs.existsSync(webDistPath)) {
    app.use(express.static(webDistPath));
    app.get("*", (req, res, next) => {
      if (req.path.startsWith("/api")) return next();
      const reqPath = req.path.replace(/\/$/, "");
      const htmlFile = path.join(webDistPath, reqPath.endsWith(".html") ? reqPath : reqPath + ".html");
      
      // 1. Try exact match (e.g., /rituale -> /rituale.html)
      if (fs.existsSync(htmlFile)) {
        res.sendFile(htmlFile);
        return;
      }
      
      // 2. Try dynamic route match (e.g., /rituale/some-slug -> /rituale/[slug].html)
      //    Expo Router generates [param].html files for dynamic routes
      const segments = reqPath.split("/").filter(Boolean);
      if (segments.length >= 2) {
        const parentDir = path.join(webDistPath, ...segments.slice(0, -1));
        if (fs.existsSync(parentDir)) {
          // Look for [slug].html, [id].html, or any [param].html in the parent directory
          try {
            const files = fs.readdirSync(parentDir);
            const dynamicFile = files.find(f => f.startsWith("[") && f.endsWith("].html"));
            if (dynamicFile) {
              res.sendFile(path.join(parentDir, dynamicFile));
              return;
            }
          } catch (e) {
            // ignore read errors
          }
        }
      }
      
      // 3. Fallback to index.html for SPA routing
      if (isWebAssetPath(req.path)) { res.sendStatus(404); return; }
      res.sendFile(path.join(webDistPath, "index.html"));
    });
  }

  return { app, previewOnly };
}

async function startServer() {
  const { app, previewOnly } = createRestApp();
  const server = createServer(app);
  const preferredPort = parseInt(process.env.PORT || "3000");
  const port = await findAvailablePort(preferredPort);
  server.listen(port, () => {
    console.log(`[api] server listening on port ${port}`);
    // Nur ein Produktionsprozess übernimmt den bestehenden Push-Zeitplan.
    if (!previewOnly && process.env.ENABLE_DAILY_PUSH_CRON !== "false") {
      startDailyPushCron();
    } else {
      console.log("[daily-push] Cron in diesem Prozess deaktiviert (keine doppelten Sendungen).");
    }
  });
}

if (!process.env.VITEST && process.env.SECURITY_REST_TEST !== "1") startServer().catch(() => console.error("[api] Serverstart fehlgeschlagen"));
