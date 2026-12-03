/**
 * Seelenjournal – Express REST API Routen
 * Separates JWT-System, unabhängig von Community-Login
 */
import { Router, Request, Response, NextFunction } from "express";
import { issueJournalSession, verifyJournalSession, revokeJournalSession, revokeClientJournalSessions, requestRateLimit, verifyJournalPassword, validPassword, redactJournalClient, issueAttachmentTicket, verifyAttachmentTicket } from "./security-rest-auth";
import { fetchApprovedAttachment } from "./security-rest-fetch";
import { storagePut } from "./storage";

async function uploadFile(fileKey: string, buffer: Buffer, mimetype: string): Promise<string> {
  // Upload zum eingebauten S3-Speicher (keine extra Konfiguration nötig)
  try {
    const { url } = await storagePut(fileKey, buffer, mimetype);
    return url;
  } catch (err: any) {
    throw new Error("Datei-Upload fehlgeschlagen");
  }
}
import multer from "multer";
import * as sjDb from "./seelenjournal-db";
import { sendSeelenjournalMessageNotification, sendSeelenjournalEntryNotification } from "./email";

const router = Router();

router.use((_req, res, next) => { res.setHeader("Cache-Control", "private, no-store"); res.setHeader("X-Content-Type-Options", "nosniff"); res.setHeader("Referrer-Policy", "no-referrer"); next(); });
function bearer(req: Request): string { return req.headers.authorization?.replace(/^Bearer\s+/i, "") || ""; }
async function activeClient(clientId: number): Promise<boolean> {
  const client = await sjDb.getJournalClientById(clientId);
  return !!client && Number(client.isActive) === 1;
}
async function authClient(req: Request, res: Response, next: NextFunction) {
  const claims = verifyJournalSession(bearer(req));
  if (!claims || claims.role !== "client" || !claims.clientId) { res.status(401).json({ error: "Nicht autorisiert" }); return; }
  try {
    if (!await activeClient(claims.clientId)) { res.status(401).json({ error: "Zugang nicht verfügbar" }); return; }
    (req as any).sjClientId = claims.clientId;
    next();
  } catch { res.status(503).json({ error: "Zugang kann nicht geprüft werden" }); }
}
function authAdmin(req: Request, res: Response, next: NextFunction) {
  const claims = verifyJournalSession(bearer(req));
  if (!claims || claims.role !== "admin") { res.status(401).json({ error: "Admin-Anmeldung erforderlich" }); return; }
  next();
}
function attachmentResponse(req: Request, attachment: any) {
  const ticket = issueAttachmentTicket(bearer(req), Number(attachment.id));
  return { id: attachment.id, entryId: attachment.entryId, filename: attachment.filename, type: attachment.type, url: `/api/seelenjournal/download/${attachment.id}?ticket=${ticket}` };
}
router.post("/logout", (req, res) => { revokeJournalSession(bearer(req)); res.json({ success: true }); });
router.post("/admin/logout", authAdmin, (req, res) => { revokeJournalSession(bearer(req)); res.json({ success: true }); });
const loginThrottle = requestRateLimit(10);

// File upload (max 10 MB)
const upload = multer({ limits: { fileSize: 10 * 1024 * 1024 } });

// ══════════════════════════════════════════════════════════════
// KLIENTINNEN-ROUTEN
// ══════════════════════════════════════════════════════════════

// Login
router.post("/login", loginThrottle, async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;
    if (typeof email !== "string" || email.length > 320 || typeof password !== "string" || password.length > 256) { res.status(400).json({ error: "E-Mail und Passwort erforderlich" }); return; }
    const client = await sjDb.getJournalClientByEmail(email);
    const valid = await verifyJournalPassword(password, client?.password);
    if (!client || Number(client.isActive) !== 1 || !valid) { res.status(401).json({ error: "Anmeldung nicht möglich. Bitte Zugang prüfen oder die Seelenplanerin kontaktieren." }); return; }
    const token = issueJournalSession("client", Number(client.id));
    res.json({ success: true, token, client: { id: client.id, name: client.name, email: client.email } });
  } catch (err: any) {
    res.status(500).json({ error: "Anfrage fehlgeschlagen" });
  }
});

// Profil
router.get("/me", authClient, async (req: Request, res: Response) => {
  try {
    const client = await sjDb.getJournalClientById((req as any).sjClientId);
    if (!client) { res.status(404).json({ error: "Nicht gefunden" }); return; }
    res.json({ id: client.id, name: client.name, email: client.email, readingDate: client.readingDate });
  } catch (err: any) {
    res.status(500).json({ error: "Anfrage fehlgeschlagen" });
  }
});

// Eigene Einträge (nur veröffentlichte)
router.get("/entries", authClient, async (req: Request, res: Response) => {
  try {
    const entries = await sjDb.getClientEntries((req as any).sjClientId, true);
    // Für jeden Eintrag die Anhänge laden
    const entriesWithAttachments = await Promise.all(entries.map(async (entry: any) => {
      const attachments = await sjDb.getEntryAttachments(entry.id);
      return { ...entry, attachments: attachments.map((item: any) => attachmentResponse(req, item)) };
    }));
    res.json(entriesWithAttachments);
  } catch (err: any) {
    res.status(500).json({ error: "Anfrage fehlgeschlagen" });
  }
});

// Einzelner Eintrag
router.get("/entries/:id", authClient, async (req: Request, res: Response) => {
  try {
    const entry = await sjDb.getEntryById(parseInt(req.params.id));
    if (!entry || Number(entry.clientId) !== (req as any).sjClientId || Number(entry.isPublished) !== 1) {
      res.status(404).json({ error: "Eintrag nicht gefunden" }); return;
    }
    const attachments = await sjDb.getEntryAttachments(entry.id);
    res.json({ ...entry, attachments: attachments.map((item: any) => attachmentResponse(req, item)) });
  } catch (err: any) {
    res.status(500).json({ error: "Anfrage fehlgeschlagen" });
  }
});

// Nachrichten lesen
router.get("/messages", authClient, async (req: Request, res: Response) => {
  try {
    const clientId = (req as any).sjClientId;
    const messages = await sjDb.getClientMessages(clientId);
    res.json(messages);
  } catch (err: any) {
    res.status(500).json({ error: "Anfrage fehlgeschlagen" });
  }
});

// Nachricht senden (Klientin → Lara)
router.post("/messages", authClient, async (req: Request, res: Response) => {
  try {
    const { content } = req.body;
    if (typeof content !== "string" || !content.trim() || content.length > 20000) { res.status(400).json({ error: "Nachricht darf nicht leer sein" }); return; }
    const id = await sjDb.createMessage({
      clientId: (req as any).sjClientId,
      content: content.trim(),
      fromAdmin: 0,
    });

    // Never broadcast private journal messages or client names to all registered devices.

    res.json({ success: true, id });
  } catch (err: any) {
    res.status(500).json({ error: "Anfrage fehlgeschlagen" });
  }
});

// Ungelesene Nachrichten zählen
router.get("/unread-count", authClient, async (req: Request, res: Response) => {
  try {
    const count = await sjDb.getUnreadMessageCount((req as any).sjClientId, 1);
    res.json({ count });
  } catch (err: any) {
    res.status(500).json({ error: "Anfrage fehlgeschlagen" });
  }
});

// ══════════════════════════════════════════════════════════════
// ADMIN-ROUTEN
// ══════════════════════════════════════════════════════════════

// Admin-Login
router.post("/admin/login", loginThrottle, async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;
    const configuredEmail = process.env.SEELENJOURNAL_ADMIN_EMAIL;
    const configuredHash = process.env.SEELENJOURNAL_ADMIN_PASSWORD_HASH;
    if (!configuredEmail || !configuredHash) { res.status(503).json({ error: "Sichere Journal-Adminanmeldung muss eingerichtet werden" }); return; }
    const valid = await verifyJournalPassword(password, configuredHash);
    if (typeof email === "string" && email.toLowerCase().trim() === configuredEmail.toLowerCase().trim() && valid) {
      const token = issueJournalSession("admin");
      res.json({ success: true, token });
    } else {
      res.status(401).json({ error: "Ungültige Admin-Zugangsdaten" });
    }
  } catch (err: any) {
    res.status(500).json({ error: "Anfrage fehlgeschlagen" });
  }
});

// Alle Klientinnen
router.get("/admin/clients", authAdmin, async (_req: Request, res: Response) => {
  try {
    const clients = await sjDb.getAllJournalClients();
    const unreadMap = await sjDb.getClientsWithUnreadMessages();
    const clientsWithUnread = clients.map((c: any) => ({
      ...redactJournalClient(c),
      unreadMessages: Number(unreadMap.find((u: any) => u.clientId === c.id)?.count || 0),
    }));
    res.json(clientsWithUnread);
  } catch (err: any) {
    res.status(500).json({ error: "Anfrage fehlgeschlagen" });
  }
});

// Klientin anlegen
router.post("/admin/clients", authAdmin, async (req: Request, res: Response) => {
  try {
    const { email, password, name, readingDate, internalNote } = req.body;
    if (typeof email !== "string" || !/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(email) || email.length > 320 || !validPassword(password) || typeof name !== "string" || !name || name.length > 255) {
      res.status(400).json({ error: "E-Mail, Passwort und Name sind erforderlich" }); return;
    }
    const existing = await sjDb.getJournalClientByEmail(email);
    if (existing) { res.status(400).json({ error: "E-Mail bereits vorhanden" }); return; }
    // Timeout wrapper to prevent hanging DB operations
    const timeoutPromise = new Promise<never>((_, reject) => 
      setTimeout(() => reject(new Error("Datenbank-Timeout: Operation dauerte zu lange (15s)")), 15000)
    );
    const id = await Promise.race([
      sjDb.createJournalClient({
        email, password, name,
        readingDate: readingDate ? new Date(readingDate) : null,
        internalNote: internalNote || null,
      }),
      timeoutPromise,
    ]);
    res.json({ success: true, id });
  } catch (err: any) {
    res.status(500).json({ error: "Anfrage fehlgeschlagen" });
  }
});

// Klientin bearbeiten
router.put("/admin/clients/:id", authAdmin, async (req: Request, res: Response) => {
  try {
    const id = parseInt(req.params.id);
    const { name, password, readingDate, internalNote, isActive } = req.body;
    const updateData: any = {};
    if (name !== undefined) { if (typeof name !== "string" || !name || name.length > 255) { res.status(400).json({ error: "Ungültiger Name" }); return; } updateData.name = name; }
    if (password !== undefined) { if (!validPassword(password)) { res.status(400).json({ error: "Passwort muss 12 bis 255 Zeichen lang sein" }); return; } updateData.password = password; }
    if (readingDate !== undefined) updateData.readingDate = readingDate ? new Date(readingDate) : null;
    if (internalNote !== undefined) updateData.internalNote = internalNote;
    if (isActive !== undefined) { if (![0, 1].includes(isActive)) { res.status(400).json({ error: "Ungültiger Status" }); return; } updateData.isActive = isActive; }
    await sjDb.updateJournalClient(id, updateData);
    if (password !== undefined || isActive === 0) revokeClientJournalSessions(id);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: "Anfrage fehlgeschlagen" });
  }
});

// Klientin löschen
router.delete("/admin/clients/:id", authAdmin, async (req: Request, res: Response) => {
  try {
    await sjDb.deleteJournalClient(parseInt(req.params.id));
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: "Anfrage fehlgeschlagen" });
  }
});

// Einträge einer Klientin (Admin sieht alle, auch Entwürfe)
router.get("/admin/clients/:id/entries", authAdmin, async (req: Request, res: Response) => {
  try {
    const entries = await sjDb.getClientEntries(parseInt(req.params.id), false);
    const entriesWithAttachments = await Promise.all(entries.map(async (entry: any) => {
      const attachments = await sjDb.getEntryAttachments(entry.id);
      return { ...entry, attachments: attachments.map((item: any) => attachmentResponse(req, item)) };
    }));
    res.json(entriesWithAttachments);
  } catch (err: any) {
    res.status(500).json({ error: "Anfrage fehlgeschlagen" });
  }
});

// Neuen Eintrag erstellen (Admin)
router.post("/admin/clients/:id/entries", authAdmin, async (req: Request, res: Response) => {
  try {
    const clientId = parseInt(req.params.id);
    const { title, content, category, date, isPublished } = req.body;
    if (typeof title !== "string" || !title.trim() || title.length > 500) { res.status(400).json({ error: "Titel erforderlich" }); return; }
    const id = await sjDb.createEntry({
      clientId, title, content: content || null,
      category: category || null,
      date: date ? new Date(date) : new Date(),
      isPublished: isPublished ?? 0,
    });

    // E-Mail-Benachrichtigung an Klientin senden wenn veröffentlicht
    if (Number(isPublished) === 1) {
      const client = await sjDb.getJournalClientById(clientId);
      if (client?.email) {
        sendSeelenjournalEntryNotification({
          toEmail: client.email,
          toName: client.name,
          entryTitle: title,
          entryCategory: category || undefined,
        }).catch(err => console.error("[Seelenjournal] Eintrag-E-Mail Fehler:", err));
      }
    }

    res.json({ success: true, id });
  } catch (err: any) {
    res.status(500).json({ error: "Anfrage fehlgeschlagen" });
  }
});

// Eintrag bearbeiten
router.put("/admin/entries/:entryId", authAdmin, async (req: Request, res: Response) => {
  try {
    const entryId = parseInt(req.params.entryId);
    const { title, content, category, date, isPublished } = req.body;

    const updateData: any = {};
    if (title !== undefined) updateData.title = title;
    if (content !== undefined) updateData.content = content;
    if (category !== undefined) updateData.category = category;
    if (date !== undefined) updateData.date = new Date(date);
    if (isPublished !== undefined) updateData.isPublished = isPublished;
    
    await sjDb.updateEntry(entryId, updateData);

    // E-Mail-Benachrichtigung wenn Eintrag veröffentlicht wird
    if (Number(isPublished) === 1) {
      const entry = await sjDb.getEntryById(entryId);
      if (entry) {
        const client = await sjDb.getJournalClientById(entry.clientId);
        if (client?.email) {
          try {
            const emailResult = await sendSeelenjournalEntryNotification({
              toEmail: client.email,
              toName: client.name,
              entryTitle: entry.title,
              entryCategory: entry.category || undefined,
            });
          } catch (emailErr) {
          }
        } else {
        }
      } else {
      }
    }

    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: "Anfrage fehlgeschlagen" });
  }
});

// Eintrag löschen
router.delete("/admin/entries/:entryId", authAdmin, async (req: Request, res: Response) => {
  try {
    await sjDb.deleteEntry(parseInt(req.params.entryId));
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: "Anfrage fehlgeschlagen" });
  }
});

// Dateien hochladen (PDF oder Bild) – unterstützt Einzel- und Multi-Upload (max 20 Dateien)
router.post("/admin/upload", authAdmin, upload.array("file", 20), async (req: Request, res: Response) => {
  try {
    const files = req.files as Express.Multer.File[] | undefined;
    const entryId = parseInt(req.body.entryId);
    if (!files || files.length === 0 || !entryId) {
      res.status(400).json({ error: "Mindestens eine Datei und entryId erforderlich" }); return;
    }

    if (!await sjDb.getEntryById(entryId)) { res.status(404).json({ error: "Eintrag nicht gefunden" }); return; }
    const allowedTypes = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
    const results: any[] = [];
    const errors: string[] = [];

    for (const file of files) {
      if (!allowedTypes.includes(file.mimetype)) {
        errors.push(`${file.originalname}: Typ nicht erlaubt (${file.mimetype})`);
        continue;
      }
      try {
        const randomSuffix = Math.random().toString(36).slice(2, 8);
        const safeName = (file.originalname || "file").replace(/[^a-zA-Z0-9._-]/g, "_");
        // Endung ans Ende setzen damit Cloudinary den korrekten Content-Type liefert
        const extMatch = safeName.match(/\.[^.]+$/);
        const ext = extMatch ? extMatch[0] : "";
        const nameWithoutExt = ext ? safeName.slice(0, -ext.length) : safeName;
        const fileKey = `seelenjournal/${entryId}/${nameWithoutExt}-${randomSuffix}${ext}`;
        const fileUrl = await uploadFile(fileKey, file.buffer, file.mimetype);

        const type = file.mimetype === "application/pdf" ? "pdf" : "image";
        const attachmentId = await sjDb.createAttachment({
          entryId, filename: file.originalname || safeName, url: fileUrl, type,
        });
        results.push(attachmentResponse(req, { id: attachmentId, entryId, type, filename: file.originalname }));
      } catch (fileErr: any) {
        errors.push("Datei-Upload fehlgeschlagen");
      }
    }

    res.json({ success: true, uploaded: results.length, total: files.length, files: results, errors });
  } catch (err: any) {
    res.status(500).json({ error: "Anfrage fehlgeschlagen" });
  }
});

// Every download verifies the current session, publication and ownership before any upstream request.
router.get("/download/:id", async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id <= 0) { res.status(404).json({ error: "Anhang nicht gefunden" }); return; }
    const claims = verifyJournalSession(bearer(req)) || verifyAttachmentTicket(req.query.ticket, id);
    if (!claims) { res.status(401).json({ error: "Anmeldung erforderlich" }); return; }
    const attachment = await sjDb.getAttachmentById(id);
    if (!attachment) { res.status(404).json({ error: "Anhang nicht gefunden" }); return; }
    const entry = await sjDb.getEntryById(Number(attachment.entryId));
    if (!entry || (claims.role !== "admin" && (Number(entry.clientId) !== claims.clientId || Number(entry.isPublished) !== 1 || !await activeClient(claims.clientId!)))) { res.status(404).json({ error: "Anhang nicht gefunden" }); return; }
    const buffer = await fetchApprovedAttachment(attachment.url);
    res.setHeader("Content-Type", attachment.type === "pdf" ? "application/pdf" : "image/jpeg");
    res.setHeader("Content-Disposition", `inline; filename="${String(attachment.filename).replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 180)}"`);
    res.setHeader("Content-Length", buffer.length.toString());
    res.send(buffer);
  } catch { res.status(502).json({ error: "Datei konnte nicht sicher geladen werden" }); }
});
router.post("/messages/read", authClient, async (req, res) => {
  try { await sjDb.markMessagesAsRead((req as any).sjClientId, 1); res.json({ success: true }); }
  catch { res.status(500).json({ error: "Anfrage fehlgeschlagen" }); }
});
router.post("/admin/clients/:id/messages/read", authAdmin, async (req, res) => {
  try { await sjDb.markMessagesAsRead(Number(req.params.id), 0); res.json({ success: true }); }
  catch { res.status(500).json({ error: "Anfrage fehlgeschlagen" }); }
});

// Anhang löschen
router.delete("/admin/attachments/:id", authAdmin, async (req: Request, res: Response) => {
  try {
    await sjDb.deleteAttachment(parseInt(req.params.id));
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: "Anfrage fehlgeschlagen" });
  }
});

// Nachrichten einer Klientin (Admin)
router.get("/admin/clients/:id/messages", authAdmin, async (req: Request, res: Response) => {
  try {
    const clientId = parseInt(req.params.id);
    const messages = await sjDb.getClientMessages(clientId);
    res.json(messages);
  } catch (err: any) {
    res.status(500).json({ error: "Anfrage fehlgeschlagen" });
  }
});

// Nachricht senden (Admin → Klientin)
router.post("/admin/clients/:id/messages", authAdmin, async (req: Request, res: Response) => {
  try {
    const clientId = parseInt(req.params.id);
    const { content } = req.body;
    if (typeof content !== "string" || !content.trim() || content.length > 20000) { res.status(400).json({ error: "Nachricht darf nicht leer sein" }); return; }
    const id = await sjDb.createMessage({
      clientId, content: content.trim(), fromAdmin: 1,
    });

    // E-Mail-Benachrichtigung an Klientin senden (async, nicht blockierend)
    const client = await sjDb.getJournalClientById(clientId);
    if (client?.email) {
      sendSeelenjournalMessageNotification({
        toEmail: client.email,
        toName: client.name,
        messagePreview: content.trim(),
      }).catch(err => console.error("[Seelenjournal] E-Mail-Benachrichtigung Fehler:", err));
    }

    res.json({ success: true, id });
  } catch (err: any) {
    res.status(500).json({ error: "Anfrage fehlgeschlagen" });
  }
});

// Dateien werden jetzt über Cloudinary ausgeliefert (permanente URLs)

export default router;
