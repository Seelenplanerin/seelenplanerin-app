import { z } from "zod";
import { randomInt } from "node:crypto";
import { COOKIE_NAME } from "../shared/const.js";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";
import { TRPCError } from "@trpc/server";
import {
  COMMUNITY_LOGIN_ERROR, COMMUNITY_RECOVERY_MESSAGE, COMMUNITY_SESSION_MS,
  consumeCommunityLoginAttempt, verifyCommunityPassword, hashCommunityPassword,
  issueCommunityToken, requireCommunitySession, publicCommunityUser,
  communityRequestToken, revokeCommunityToken, isVerifiedAdmin, isHttpsAudioUrl,
  adminCommunityUser,
} from "./community-auth";
import { protectedAudioUrlFor } from "./private-audio";
import { sendBroadcastEmail, sendAcademyWaitlistEmail, sendAcademyNotificationToOwner, verifySmtpConnection } from "./email";
import { storagePut } from "./storage";
import * as db from "./db";
import type { CommunityUser, Meditation, CommunityQuestion } from "../drizzle/schema";
export const rauhAdminProcedure = publicProcedure.use(async ({ ctx, next }) => {
  ctx.res.setHeader?.("Cache-Control", "no-store");
  if (!isVerifiedAdmin(ctx)) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Serverseitige Admin-Anmeldung erforderlich." });
  }
  return next();
});
export const communityProcedure = publicProcedure.use(async ({ ctx, next }) => {
  const communityUser = await requireCommunitySession(ctx);
  return next({ ctx: { ...ctx, communityUser } });
});
export const communityOrAdminProcedure = publicProcedure.use(async ({ ctx, next }) => {
  ctx.res.setHeader?.("Cache-Control", "no-store");
  const communityAdmin = isVerifiedAdmin(ctx);
  const communityUser = communityAdmin ? null : await requireCommunitySession(ctx);
  return next({ ctx: { ...ctx, communityAdmin, communityUser } });
});
function requireOwnIdentity(email: string, ctx: { communityAdmin: boolean; communityUser: { email: string } | null }) {
  if (!ctx.communityAdmin && email.trim().toLowerCase() !== ctx.communityUser?.email.toLowerCase()) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Nur das eigene Konto darf bearbeitet werden." });
  }
}
function meditationResponse(m: Meditation) {
  return { id: m.id, title: m.title, description: m.description, emoji: m.emoji,
    audioUrl: m.isPremium === 1 ? protectedAudioUrlFor(m.id) : m.audioUrl,
    isPremium: m.isPremium, isActive: m.isActive, createdAt: m.createdAt };
}
export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(({ ctx }) => ctx.user ? { id: ctx.user.id, name: ctx.user.name, email: ctx.user.email, role: ctx.user.role } : null),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return {
        success: true,
      } as const;
    }),
  }),

  email: router({
    verifySmtp: rauhAdminProcedure.query(async () => {
      const result = await verifySmtpConnection();
      return result.success ? { success: true } : { success: false, error: "SMTP-Verbindung kann derzeit nicht bestätigt werden." };
    }),

    sendWelcome: rauhAdminProcedure
      .input(z.object({
        toEmail: z.string().email(),
        toName: z.string().min(1),
        tempPassword: z.string().min(1),
      }))
      .mutation((): { success: boolean } => {
        throw new TRPCError({ code: "FORBIDDEN", message: "Passwörter werden nicht per E-Mail versendet." });
      }),

    sendPasswordReset: rauhAdminProcedure
      .input(z.object({
        toEmail: z.string().email(),
        toName: z.string().min(1),
        tempPassword: z.string().min(1),
      }))
      .mutation((): { success: boolean } => {
        throw new TRPCError({ code: "FORBIDDEN", message: "Passwörter werden nicht per E-Mail versendet." });
      }),

    sendBroadcast: rauhAdminProcedure
      .input(z.object({
        subject: z.string().min(1),
        message: z.string().min(1),
      }))
      .mutation(async ({ input }) => {
        // Nur Community-Mitglieder mit E-Mail-Einwilligung laden (DSGVO-konform)
        const usersWithConsent = await db.getCommunityUsersWithEmailConsent();
        const recipients = usersWithConsent.map((u: any) => ({ email: u.email, name: u.name }));
        if (recipients.length === 0) {
          return { success: false, sent: 0, failed: 0, errors: ["Keine Mitglieder mit E-Mail-Einwilligung vorhanden."] };
        }
        const result = await sendBroadcastEmail({ recipients, subject: input.subject, message: input.message });
        return { success: result.success, sent: result.sent, failed: result.failed,
          errors: result.failed ? ["Ein Teil des Versands konnte nicht bestätigt werden."] : [] };
      }),
  }),

  meditations: router({
    publicList: publicProcedure.query(async ({ ctx }) => {
      ctx.res.setHeader?.("Cache-Control", "no-store");
      const rows: Meditation[] = await db.getActiveMeditations();
      return rows.filter(m => m.isActive === 1 && m.isPremium === 0 && isHttpsAudioUrl(m.audioUrl)).map(meditationResponse);
    }),
    premiumMedia: communityOrAdminProcedure.query(() => ({ mantraAudioUrl: protectedAudioUrlFor("mantra") })),
    // Alle aktiven Meditationen laden (für Community-Screen)
    list: communityOrAdminProcedure.query(async () => {
      const rows: Meditation[] = await db.getActiveMeditations();
      return rows.filter(m => m.isActive === 1 && isHttpsAudioUrl(m.audioUrl))
        .map(meditationResponse);
    }),

    // Alle Meditationen laden (für Admin)
    listAll: rauhAdminProcedure.query(async () => {
      const rows: Meditation[] = await db.getAllMeditations();
      return rows.map(meditationResponse);
    }),

    // Neue Meditation erstellen
    create: rauhAdminProcedure
      .input(z.object({
        title: z.string().min(1),
        description: z.string().optional(),
        emoji: z.string().optional(),
        audioUrl: z.string().refine(isHttpsAudioUrl, "Eine echte HTTPS-Audio-URL ist erforderlich."),
        isPremium: z.union([z.literal(0), z.literal(1)]).default(1),
      }))
      .mutation(async ({ input }) => {
        const id = await db.createMeditation({
          title: input.title,
          description: input.description || null,
          emoji: input.emoji || "🧘\u200d\u2640\ufe0f",
          audioUrl: input.audioUrl,
          isPremium: input.isPremium,
        });
        return { success: true, id };
      }),

    // Meditation löschen
    delete: rauhAdminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        await db.deleteMeditation(input.id);
        return { success: true };
      }),

    // Meditation aktualisieren
    update: rauhAdminProcedure
      .input(z.object({
        id: z.number(),
        title: z.string().optional(),
        description: z.string().optional(),
        emoji: z.string().optional(),
        isPremium: z.union([z.literal(0), z.literal(1)]).optional(),
        isActive: z.union([z.literal(0), z.literal(1)]).optional(),
      }))
      .mutation(async ({ input }) => {
        const { id, ...data } = input;
        await db.updateMeditation(id, data);
        return { success: true };
      }),
  }),

  communityUsers: router({
    login: publicProcedure
      .input(z.object({ email: z.string().trim().email().max(320), password: z.string().min(1).max(255) }))
      .mutation(async ({ input, ctx }) => {
        ctx.res.setHeader?.("Cache-Control", "no-store");
        const email = input.email.toLowerCase();
        if (!consumeCommunityLoginAttempt(ctx.req.ip || ctx.req.socket?.remoteAddress || "unknown", email)) {
          return { success: false as const, error: COMMUNITY_LOGIN_ERROR };
        }
        const user = await db.getCommunityUserByEmail(email);
        const validPassword = await verifyCommunityPassword(input.password, user?.password);
        if (!user || !validPassword || user.isActive !== 1) return { success: false as const, error: COMMUNITY_LOGIN_ERROR };
        return { success: true as const, token: issueCommunityToken(user), expiresIn: COMMUNITY_SESSION_MS / 1000, user: publicCommunityUser(user) };
      }),
    me: communityProcedure.query(({ ctx }) => publicCommunityUser(ctx.communityUser)),
    logout: communityProcedure.mutation(({ ctx }) => {
      revokeCommunityToken(communityRequestToken(ctx));
      return { success: true as const };
    }),
    recovery: publicProcedure.mutation(() => ({ success: true as const, message: COMMUNITY_RECOVERY_MESSAGE })),

    // Alle Nutzer laden (für Admin)
    list: rauhAdminProcedure.query(async () => {
      const users: CommunityUser[] = await db.getAllCommunityUsers();
      return users.map(adminCommunityUser);
    }),

    // Mitgliedschaft ausschließlich durch echte Admins anlegen
    create: rauhAdminProcedure
      .input(z.object({
        email: z.string().trim().email().max(320).transform(value => value.toLowerCase()),
        password: z.string().min(6).max(255),
        name: z.string().trim().min(1).max(255),
        mustChangePassword: z.union([z.literal(0), z.literal(1)]).default(0),
      }))
      .mutation(async ({ input }) => {
        const existing = await db.getCommunityUserByEmail(input.email);
        if (existing) return { success: false as const, error: "exists" };
        const id = await db.createCommunityUser({ ...input, password: await hashCommunityPassword(input.password),
          mustChangePassword: input.password.length < 12 ? 1 : input.mustChangePassword });
        return { success: true as const, id };
      }),

    // Nutzer aktualisieren (Passwort ändern etc.)
    update: communityOrAdminProcedure
      .input(z.object({
        email: z.string().trim().email().max(320),
        password: z.string().min(6).max(255).optional(),
        name: z.string().trim().min(1).max(255).optional(),
        mustChangePassword: z.union([z.literal(0), z.literal(1)]).optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        requireOwnIdentity(input.email, ctx);
        const { email: requestedEmail, ...data } = input;
        const email = ctx.communityAdmin ? requestedEmail.toLowerCase() : ctx.communityUser!.email;
        if (!ctx.communityAdmin && data.password !== undefined && data.password.length < 12) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Dein eigenes neues Passwort muss mindestens zwölf Zeichen lang sein." });
        }
        if (!ctx.communityAdmin && data.mustChangePassword !== undefined && (data.mustChangePassword !== 0 || !data.password)) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Die Passwortpflicht kann nur mit einem neuen Passwort erfüllt werden." });
        }
        const updateData: Record<string, any> = {};
        if (data.password !== undefined) updateData.password = await hashCommunityPassword(data.password);
        if (data.name !== undefined) updateData.name = data.name;
        if (data.mustChangePassword !== undefined) updateData.mustChangePassword = data.mustChangePassword;
        if (ctx.communityAdmin && data.password !== undefined && data.password.length < 12) updateData.mustChangePassword = 1;
        if (!Object.keys(updateData).length) return { success: true as const, token: undefined };
        await db.updateCommunityUser(email, updateData);
        // Password changes invalidate every old fingerprint; rotate only this verified session.
        const updated = await db.getCommunityUserByEmail(email);
        return { success: true, token: !ctx.communityAdmin && updated ? issueCommunityToken(updated) : undefined };
      }),

    // Nutzer löschen
    delete: rauhAdminProcedure
      .input(z.object({ email: z.string().email() }))
      .mutation(async ({ input }) => {
        await db.deleteCommunityUser(input.email);
        return { success: true };
      }),

    // E-Mail-Einwilligung setzen/lesen
    updateEmailConsent: communityOrAdminProcedure
      .input(z.object({
        email: z.string().email(),
        consent: z.boolean(),
      }))
      .mutation(async ({ input, ctx }) => {
        requireOwnIdentity(input.email, ctx);
        await db.updateCommunityUserEmailConsent(ctx.communityAdmin ? input.email.toLowerCase() : ctx.communityUser!.email, input.consent);
        return { success: true };
      }),

    getEmailConsent: communityOrAdminProcedure
      .input(z.object({ email: z.string().email() }))
      .query(async ({ input, ctx }) => {
        requireOwnIdentity(input.email, ctx);
        const user = await db.getCommunityUserByEmail(ctx.communityAdmin ? input.email.toLowerCase() : ctx.communityUser!.email);
        if (!user) return { consent: false, consentDate: null };
        return {
          consent: (user as any).emailConsent === 1,
          consentDate: (user as any).emailConsentDate || null,
        };
      }),
  }),

  // ── Push-Benachrichtigungen ──
  push: router({
    // Token registrieren (wird beim App-Start aufgerufen)
    registerToken: publicProcedure
      .input(z.object({
        token: z.string().min(1),
        platform: z.string().optional(),
        communityEmail: z.string().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        // Anonymous device registrations stay possible; account linkage is server-derived only.
        let communityEmail: string | undefined;
        if (input.communityEmail || ctx.req.headers["x-community-token"]) {
          const member = await requireCommunitySession(ctx);
          communityEmail = member.email;
        }
        try {
          await db.registerPushToken({ ...input, communityEmail });
          return { success: true };
        } catch {
          return { success: false, error: "Die Registrierung kann derzeit nicht bestätigt werden." };
        }
      }),

    // Anzahl registrierter Geräte
    tokenCount: rauhAdminProcedure.query(async () => {
      return db.getPushTokenCount();
    }),

    // Getrennte Statistik für Admin: native Geräte, Web-Abos und Mitgliederzuordnung
    stats: rauhAdminProcedure.query(async () => {
      return db.getPushRegistrationStats();
    }),

    // Push-Nachricht an alle senden (Admin)
    sendToAll: rauhAdminProcedure
      .input(z.object({
        title: z.string().min(1),
        body: z.string().min(1),
        data: z.string().optional(), // JSON-String
      }))
      .mutation(async ({ input }) => {
        const tokens = await db.getAllActivePushTokens();
        
        // Auch Web-Push an Android PWA-Nutzerinnen senden
        let webPushSent = 0;
        let webPushFailed = 0;
        try {
          const { sendWebPushToAll } = await import("./web-push");
          const webResult = await sendWebPushToAll({
            title: input.title,
            body: input.body,
            data: input.data ? JSON.parse(input.data) : { url: "/" },
          });
          webPushSent = webResult.sent;
          webPushFailed = webResult.failed;
        } catch {
          console.error("[Push] Web-Push konnte nicht bestätigt werden.");
        }

        if (tokens.length === 0 && webPushSent === 0) {
          return { success: false, sent: 0, failed: 0, error: "Keine registrierten Ger\u00e4te vorhanden." };
        }
        
        // Wenn keine Expo-Tokens aber Web-Push erfolgreich
        if (tokens.length === 0) {
          return { success: true, sent: webPushSent, failed: webPushFailed, total: webPushSent + webPushFailed };
        }

        // Nachricht in Historie speichern
        const messageId = await db.createPushMessage({
          title: input.title,
          body: input.body,
          data: input.data || null,
          sentTo: tokens.length,
        });

        // Expo Push API aufrufen
        const messages = tokens.map((t: any) => ({
          to: t.token,
          sound: "default" as const,
          title: input.title,
          body: input.body,
          data: input.data ? JSON.parse(input.data) : undefined,
        }));

        // In Chunks von 100 senden (Expo-Limit)
        let sentSuccess = 0;
        let sentFailed = 0;
        const invalidTokens: string[] = [];

        for (let i = 0; i < messages.length; i += 100) {
          const chunk = messages.slice(i, i + 100);
          try {
            const response = await fetch("https://exp.host/--/api/v2/push/send", {
              method: "POST",
              headers: {
                "Accept": "application/json",
                "Accept-encoding": "gzip, deflate",
                "Content-Type": "application/json",
              },
              body: JSON.stringify(chunk),
            });
            const result = await response.json();
            if (result.data) {
              for (const ticket of result.data) {
                if (ticket.status === "ok") {
                  sentSuccess++;
                } else {
                  sentFailed++;
                  // Token deaktivieren wenn ungültig
                  if (ticket.details?.error === "DeviceNotRegistered") {
                    const idx = result.data.indexOf(ticket);
                    if (chunk[idx]) invalidTokens.push(chunk[idx].to);
                  }
                }
              }
            }
          } catch (e) {
            sentFailed += chunk.length;
          }
        }

        // Ungültige Tokens deaktivieren
        for (const token of invalidTokens) {
          await db.deactivatePushToken(token);
        }

        // Historie aktualisieren
        await db.updatePushMessage(messageId, { sentSuccess: sentSuccess + webPushSent, sentFailed: sentFailed + webPushFailed });

        return { success: true, sent: sentSuccess + webPushSent, failed: sentFailed + webPushFailed, total: tokens.length + webPushSent + webPushFailed };
      }),

    // Nachrichten-Historie (Admin)
    history: rauhAdminProcedure.query(async () => {
      return db.getPushMessageHistory();
    }),
  }),

  academy: router({
    joinWaitlist: publicProcedure
      .input(z.object({ email: z.string().email() }))
      .mutation(async ({ input }) => {
        try {
          const email = input.email.trim().toLowerCase();
          await db.addAcademyWaitlist(email);
          // Send confirmation email to subscriber
          try {
            await sendAcademyWaitlistEmail({ toEmail: email });
          } catch { console.error("Academy-Bestätigung konnte nicht versendet werden."); }
          // Send notification to Lara (hallo@seelenplanerin.de)
          try {
            await sendAcademyNotificationToOwner({ subscriberEmail: email });
          } catch { console.error("Academy-Benachrichtigung konnte nicht versendet werden."); }
          return { success: true };
        } catch (e: any) {
          if (e.message?.includes("duplicate") || e.code === "23505") {
            return { success: true, message: "Bereits eingetragen" };
          }
          throw e;
        }
      }),
    listWaitlist: rauhAdminProcedure.query(async () => {
      return db.getAcademyWaitlist();
    }),
  }),
  communityQA: router({
    list: communityOrAdminProcedure.query(async ({ ctx }) => {
      if (ctx.communityAdmin) return db.getAllCommunityQuestions();
      const rows: CommunityQuestion[] = await db.getCommunityQuestionsByEmail(ctx.communityUser!.email);
      // Defense in depth: never return a different member's question even if a data adapter regresses.
      return rows.filter(question => question.vonEmail?.toLowerCase() === ctx.communityUser!.email.toLowerCase());
    }),
    ask: communityOrAdminProcedure
      .input(z.object({ frage: z.string().trim().min(1).max(5000), von: z.string().max(255).optional(), vonEmail: z.string().max(320).optional() }))
      .mutation(async ({ input, ctx }) => {
        const identity = ctx.communityUser
          ? { von: ctx.communityUser.name, vonEmail: ctx.communityUser.email }
          : { von: ctx.user?.name || "Die Seelenplanerin", vonEmail: ctx.user?.email || undefined };
        const id = await db.createCommunityQuestion({ frage: input.frage, ...identity });
        // Never broadcast private member questions to all registered devices.
        return { success: true, id };
      }),
    answer: rauhAdminProcedure
      .input(z.object({ id: z.number(), antwort: z.string().min(1).max(10000) }))
      .mutation(async ({ input }) => {
        await db.answerCommunityQuestion(input.id, input.antwort);
        return { success: true };
      }),
    delete: rauhAdminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        await db.deleteCommunityQuestion(input.id);
        return { success: true };
      }),
  }),

  // ── Raunächte ──
  raunaechte: router({
    // Code validieren (App → Server)
    validateCode: publicProcedure
      .input(z.object({ code: z.string().min(1), deviceId: z.string().min(1) }))
      .mutation(async ({ input }) => {
        return db.validateRaunaechteCode(input.code.toUpperCase().trim(), input.deviceId);
      }),

    // Codes generieren (Admin)
    generateCodes: rauhAdminProcedure
      .input(z.object({ count: z.number().min(1).max(100), year: z.number() }))
      .mutation(async ({ input }) => {
        const codes: string[] = [];
        for (let i = 0; i < input.count; i++) {
          const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
          let code = "RN-";
          for (let j = 0; j < 4; j++) code += chars[randomInt(chars.length)];
          code += "-";
          for (let j = 0; j < 4; j++) code += chars[randomInt(chars.length)];
          codes.push(code);
        }
        await db.createRaunaechteCodesBatch(codes, input.year);
        return { success: true, codes, count: codes.length };
      }),

    // Alle Codes für ein Jahr (Admin)
    listCodes: rauhAdminProcedure
      .input(z.object({ year: z.number() }))
      .query(async ({ input }) => {
        const codes = await db.getAllRaunaechteCodesForYear(input.year);
        return codes.map((code: { id: number; code: string; year: number; isActive: number; activatedAt: Date | null; createdAt: Date }) => ({ id: code.id, code: code.code, year: code.year, isActive: code.isActive, activatedAt: code.activatedAt, createdAt: code.createdAt }));
      }),

    // Code deaktivieren (Admin)
    deactivateCode: rauhAdminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        await db.deactivateRaunaechteCode(input.id);
        return { success: true };
      }),

    // Statistiken (Admin)
    stats: rauhAdminProcedure
      .input(z.object({ year: z.number() }))
      .query(async ({ input }) => {
        return db.getRaunaechteCodeStats(input.year);
      }),
  }),

  // ── Rauhnächte Warteliste ──
  raunaechteWaitlist: router({
    list: rauhAdminProcedure.query(async () => {
      return db.getRaunaechteWaitlist();
    }),
  }),

  storage: router({
    uploadAudio: rauhAdminProcedure
      .input(z.object({
        fileName: z.string().min(1),
        base64Data: z.string().min(1),
        contentType: z.string().default("audio/mpeg"),
      }))
      .mutation(async ({ input }) => {
        try {
          const buffer = Buffer.from(input.base64Data, "base64");
          const randomSuffix = Math.random().toString(36).slice(2, 8);
          const safeFileName = input.fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
          const fileKey = `audio/${safeFileName}-${randomSuffix}.mp3`;
          const result = await storagePut(fileKey, buffer, input.contentType);
          return { success: true as const, url: result.url, key: result.key };
        } catch {
          return { success: false as const, error: "Upload fehlgeschlagen" };
        }
      }),
  }),
});

export type AppRouter = typeof appRouter;
