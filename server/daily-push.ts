/**
 * Tägliche Push-Benachrichtigung mit Tagesimpuls
 * Sendet jeden Morgen um 7:00 Uhr (Europe/Berlin) den aktuellen Tagesimpuls
 * an alle registrierten Geräte.
 */

import { getAllActivePushTokens, createPushMessage, updatePushMessage, deactivatePushToken, claimDailyImpulsePush } from "./db";
import { sendPortaltagPush } from "./portaltage";
import { sendWebPushToAll } from "./web-push";
import { sendMoonRitualPush } from "./moon-rituals";
import { RAUHNAECHTE_PROGRAM, getProgramDay, getProgramYear } from "../lib/raunaechte-program";
import { getRaunaechteDay } from "../lib/raunaechte-data";
import { getDailyImpulse, getBerlinDateKey, DAILY_IMPULSE_PUSH_TITLE, DAILY_IMPULSE_FIRST_DATE, DAILY_IMPULSE_MORNING_HOUR } from "../shared/daily-impulses";

const berlinClock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
function getBerlinHour(now: Date): number {
  return Number(berlinClock.formatToParts(now).find(part => part.type === "hour")!.value);
}

/** Identical original sentence and home deep link for both transport channels. */
export function getDailyImpulsePushPayload(now: Date) {
  const impulse = getDailyImpulse(now);
  return {
    title: DAILY_IMPULSE_PUSH_TITLE,
    body: impulse.impulse,
    url: "/",
    data: { type: "tagesimpuls", date: impulse.date, url: "/", route: "/(tabs)", screen: "home" },
  };
}

/**
 * Reserve one day's attempt before sending to either provider. The primary-key
 * claim survives restarts/parallel workers, including invitation days. Keep the
 * claim even after provider timeouts or an interrupted process: at-most-once
 * attempts avoid duplicates, but a failed/interrupted attempt may not deliver.
 * This guard also applies to the existing manual endpoint: never before the
 * first date or before 07:00 Berlin; there is no immediate/test send on startup.
 */
export async function sendDailyImpulsPush(): Promise<void> {
  const now = new Date();
  const date = getBerlinDateKey(now);
  if (date < DAILY_IMPULSE_FIRST_DATE || getBerlinHour(now) < DAILY_IMPULSE_MORNING_HOUR) return;

  try {
    const payload = getDailyImpulsePushPayload(now);
    const messageId = await claimDailyImpulsePush(date, {
      title: payload.title,
      body: payload.body,
      data: JSON.stringify(payload.data),
    });
    if (messageId === null) {
      console.log(`[daily-push] Tagesimpuls ${date} bereits reserviert. Überspringe.`);
      return;
    }

    let sentSuccess = 0;
    let sentFailed = 0;

    // Web subscriptions are independent of native tokens, including web-only use.
    try {
      const webResult = await sendWebPushToAll(payload);
      sentSuccess += webResult.sent;
      sentFailed += webResult.failed;
      console.log(`[daily-push] Web-Push: ${webResult.sent} gesendet, ${webResult.failed} fehlgeschlagen`);
    } catch {
      // Unknown number of accepted messages; never release the claim or retry.
      console.error("[daily-push] Web-Transport fehlgeschlagen; Tagesclaim bleibt bestehen.");
    }

    let tokenStrings: string[] = [];
    try {
      const tokens = await getAllActivePushTokens();
      tokenStrings = (tokens || []).map((token: { token: string }) => token.token);
    } catch {
      console.error("[daily-push] Native Empfänger nicht verfügbar; Tagesclaim bleibt bestehen.");
    }

    // Expo Push API: max 100 per request, one attempt per chunk, no retries.
    for (let start = 0; start < tokenStrings.length; start += 100) {
      const chunk = tokenStrings.slice(start, start + 100);
      try {
        const messages = chunk.map(token => ({
          to: token,
          sound: "default" as const,
          title: payload.title,
          body: payload.body,
          data: payload.data,
        }));
        const response = await fetch("https://exp.host/--/api/v2/push/send", {
          method: "POST",
          headers: { "Accept": "application/json", "Content-Type": "application/json" },
          body: JSON.stringify(messages),
        });
        if (!response.ok) {
          sentFailed += chunk.length;
          console.error(`[daily-push] Expo Push API Fehler: ${response.status}; kein erneuter Versand.`);
          continue;
        }
        const result = await response.json();
        const tickets = Array.isArray(result.data) ? result.data : [];
        for (let i = 0; i < chunk.length; i++) {
          if (tickets[i]?.status === "ok") {
            sentSuccess++;
          } else {
            sentFailed++;
            if (tickets[i]?.details?.error === "DeviceNotRegistered") {
              try {
                await deactivatePushToken(chunk[i]);
                // Never log any token, token fragment or raw provider/DB error.
                console.log("[daily-push] Nicht registriertes Gerät deaktiviert.");
              } catch {
                console.error("[daily-push] Gerät konnte nicht deaktiviert werden.");
              }
            }
          }
        }
      } catch {
        sentFailed += chunk.length;
        console.error("[daily-push] Native Transport fehlgeschlagen; Tagesclaim bleibt bestehen.");
      }
    }

    await updatePushMessage(messageId, { sentSuccess, sentFailed });
    console.log(`[daily-push] ${date}: ${sentSuccess} erfolgreich, ${sentFailed} fehlgeschlagen`);
  } catch {
    console.error("[daily-push] Tagesimpuls nicht sicher abgeschlossen; kein erneuter Transportversuch.");
  }
}

/**
 * Startet den täglichen Cron-Job.
 * Prüft jede Minute ob es 7:00 / 19:00 Uhr in Europe/Berlin ist.
 * 
 * Zeitplan:
 * - 7:00 Uhr: Tagesimpuls-Push (jeden Tag)
 * - 19:00 Uhr: Portaltag-Push (nur an Portaltagen)
 *   → Abends, damit die Nutzerin den Tag bewusst reflektieren kann
 *   → Passt zur Abend-Meditation / Journaling-Routine
 */
/**
 * Bestehender Abendhinweis: Rauhnächte mit Sperrnächten (8. Dez – 6. Jan).
 * Jeden Abend um 18:00 während der Begleitung.
 */
async function sendRaunaechteAbendPush(): Promise<void> {
  const now = new Date();
  const berlinTime = new Date(now.toLocaleString("en-US", { timeZone: "Europe/Berlin" }));
  const programYear = getProgramYear(berlinTime);
  const raunaechteTag = getProgramDay(programYear, berlinTime);
  if (raunaechteTag < 1 || raunaechteTag > RAUHNAECHTE_PROGRAM.totalDays) return;
  const content = getRaunaechteDay(programYear, raunaechteTag);
  if (!content) return; // Kein neuer Inhalt an Nachspür- oder Abschlusstag.

  console.log("[raunaechte-push] Sende Raunächte-Abend-Push...");
  try {
    const tokens = await getAllActivePushTokens();
    if (!tokens || tokens.length === 0) return;

    const thema = content.theme;
    const title = `🕯️ Inhaltstag ${content.contentDay}: ${thema}`;
    const body = "Rauhnächte mit Sperrnächten: Nimm dir heute Zeit zum Innehalten. Deine Begleitung findest du in deiner Telegram-Gruppe; alle Infos in der App.";

    // Auch an Web-Push-Subscriber senden
    sendWebPushToAll({ title, body, data: { type: "raunaechte", day: raunaechteTag } })
      .then(r => console.log(`[raunaechte-push] Web-Push: ${r.sent} gesendet, ${r.failed} fehlgeschlagen`))
      .catch(e => console.error("[raunaechte-push] Web-Push Fehler:", e));

    const messageId = await createPushMessage({
      title,
      body,
      data: JSON.stringify({ type: "raunaechte", day: raunaechteTag }),
    });

    const tokenStrings = tokens.map((t: any) => t.token);
    const messages = tokenStrings.map((token: string) => ({
      to: token,
      sound: "default" as const,
      title,
      body,
      data: { type: "raunaechte", day: raunaechteTag },
    }));

    // Sende in Chunks von 100
    let sentSuccess = 0;
    let sentFailed = 0;
    for (let i = 0; i < messages.length; i += 100) {
      const chunk = messages.slice(i, i + 100);
      try {
        const response = await fetch("https://exp.host/--/api/v2/push/send", {
          method: "POST",
          headers: { "Accept": "application/json", "Content-Type": "application/json" },
          body: JSON.stringify(chunk),
        });
        if (response.ok) {
          const result = await response.json();
          sentSuccess += (result.data || []).filter((d: any) => d.status === "ok").length;
          sentFailed += (result.data || []).filter((d: any) => d.status !== "ok").length;
        } else {
          sentFailed += chunk.length;
        }
      } catch {
        sentFailed += chunk.length;
      }
    }

    await updatePushMessage(messageId, { sentSuccess, sentFailed });
    console.log(`[raunaechte-push] Fertig: ${sentSuccess} erfolgreich, ${sentFailed} fehlgeschlagen`);
  } catch (err) {
    console.error("[raunaechte-push] Fehler:", err);
  }
}

export function startDailyPushCron(): void {
  let lastImpulsDate = "";
  let lastPortaltagDate = "";
  let lastRaunaechteDate = "";

  // Existing application-owned Render timer; no new scheduler or startup send.
  setInterval(() => {
    const now = new Date();
    // Konvertiere zu Berlin-Zeit (bestehende Abendzweige unverändert).
    const berlinTime = new Date(now.toLocaleString("en-US", { timeZone: "Europe/Berlin" }));
    const hour = berlinTime.getHours();
    const minute = berlinTime.getMinutes();
    const dateStr = berlinTime.toISOString().split("T")[0]; // YYYY-MM-DD

    const impulseDate = getBerlinDateKey(now);
    // Normal morning send at 07:00; after a restart catch up on this day only.
    // The durable claim, not this local optimization, elects the sole sender.
    if (impulseDate >= DAILY_IMPULSE_FIRST_DATE && getBerlinHour(now) >= DAILY_IMPULSE_MORNING_HOUR && lastImpulsDate !== impulseDate) {
      lastImpulsDate = impulseDate;
      sendDailyImpulsPush().catch(() => {
        console.error("[daily-push] Fehler beim Tagesimpuls; Tagesclaim wird nicht freigegeben.");
      });
    }

    // Um 19:00 Uhr: Portaltag-Push + Mond-Ritual-Push senden
    if (hour === 19 && minute === 0 && lastPortaltagDate !== dateStr) {
      lastPortaltagDate = dateStr;
      sendPortaltagPush().catch(err => {
        console.error("[portaltage] Fehler beim Senden:", err);
      });
      // Mond-Ritual senden (nur an Voll-/Neumond-Tagen)
      sendMoonRitualPush().catch(err => {
        console.error("[moon-ritual] Fehler beim Senden:", err);
      });
    }

    // Um 18:00 Uhr: Raunächte-Abend-Push (separate Zeit, damit es nicht kollidiert)
    if (hour === 18 && minute === 0 && lastRaunaechteDate !== dateStr) {
      lastRaunaechteDate = dateStr;
      sendRaunaechteAbendPush().catch(err => {
        console.error("[raunaechte-push] Fehler beim Senden:", err);
      });
    }
  }, 60_000); // Jede Minute prüfen

  console.log("[daily-push] Cron-Job gestartet: Tagesimpuls 7:00 + Portaltage/Mond-Rituale 19:00 + Raunächte 18:00 (Europe/Berlin)");
}
