import { readFileSync } from "node:fs";
import { URL } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DAILY_IMPULSES, getBerlinDateKey } from "../shared/daily-impulses";

const effects = vi.hoisted(() => ({
  claim: vi.fn(), tokens: vi.fn(), update: vi.fn(), deactivate: vi.fn(),
  create: vi.fn(), web: vi.fn(), portal: vi.fn(), moon: vi.fn(),
  fetch: vi.fn(), claimedDates: new Set<string>(),
}));
vi.mock("./db", () => ({
  claimDailyImpulsePush: effects.claim, getAllActivePushTokens: effects.tokens,
  updatePushMessage: effects.update, deactivatePushToken: effects.deactivate,
  createPushMessage: effects.create,
}));
vi.mock("./web-push", () => ({ sendWebPushToAll: effects.web }));
vi.mock("./portaltage", () => ({ sendPortaltagPush: effects.portal }));
vi.mock("./moon-rituals", () => ({ sendMoonRitualPush: effects.moon }));
vi.mock("../lib/raunaechte-program", () => ({ RAUHNAECHTE_PROGRAM: { totalDays: 30 }, getProgramDay: () => 0, getProgramYear: () => 2026 }));
vi.mock("../lib/raunaechte-data", () => ({ getRaunaechteDay: () => null }));
import { getDailyImpulsePushPayload, sendDailyImpulsPush, startDailyPushCron } from "./daily-push";

// Independent fixture copied verbatim from Lara's original attachment, not from
// generated shared data. These 58 expectations protect punctuation and wording.
const originals = readFileSync(new URL("./daily-impulses.originals.txt", import.meta.url), "utf8")
  .split(/\r?\n/).flatMap(line => {
    const match = /^(\d{2})\.(\d{2})\.(\d{4}) \([^)]+\): (.*)$/.exec(line);
    if (!match) return [];
    const [body, invitation, link] = match[4].split(" | ");
    return [{
      date: `${match[3]}-${match[2]}-${match[1]}`, body,
      type: invitation === "Einladung Seelenklang" ? "seelenklang" : invitation ? "seelenakademie" : "impuls",
      link: link ? link.replace("Knopf: ", "") : null,
    }];
  });
const dataFor = (date: string) => ({ type: "tagesimpuls", date, url: "/", route: "/(tabs)", screen: "home" });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-05T06:00:00Z")); // 07:00 Berlin
  vi.clearAllMocks();
  effects.claimedDates.clear();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", effects.fetch);
  effects.claim.mockImplementation(async (date: string) => {
    if (effects.claimedDates.has(date)) return null;
    effects.claimedDates.add(date);
    return -Number(date.replace(/-/g, ""));
  });
  effects.tokens.mockResolvedValue([{ token: "ExponentPushToken[offline-secret]" }]);
  effects.web.mockResolvedValue({ sent: 1, failed: 0 });
  effects.update.mockResolvedValue(undefined);
  effects.deactivate.mockResolvedValue(undefined);
  effects.fetch.mockResolvedValue({ ok: true, json: async () => ({ data: [{ status: "ok" }] }) });
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Tagesimpuls-Payloads gegen alle 58 unveränderten Originale (offline)", () => {
  it("enthält genau 58 aufeinanderfolgende Originale und acht Einladungen", () => {
    expect(originals).toHaveLength(58);
    expect(DAILY_IMPULSES).toHaveLength(58);
    expect(originals.filter(entry => entry.link)).toHaveLength(8);
    expect(originals[0].date).toBe("2026-12-05");
    expect(originals[57].date).toBe("2027-01-31");
    originals.forEach((entry, index) => {
      const elapsedDays = (Date.parse(`${entry.date}T12:00:00Z`) - Date.parse("2026-12-05T12:00:00Z")) / 86_400_000;
      expect(elapsedDays).toBe(index);
    });
  });
  it.each(originals)("sendet $date wörtlich, einmal und mit Startseiten-Deep-Link", async entry => {
    const now = new Date(`${entry.date}T06:00:00Z`);
    vi.setSystemTime(now);
    expect(DAILY_IMPULSES.find(impulse => impulse.date === entry.date)).toEqual({
      date: entry.date, impulse: entry.body, type: entry.type, link: entry.link,
    });
    const payload = { title: "Dein Impuls für heute 🤍", body: entry.body, url: "/", data: dataFor(entry.date) };
    expect(getDailyImpulsePushPayload(now)).toEqual(payload);
    await sendDailyImpulsPush();
    await sendDailyImpulsPush();
    expect(effects.web).toHaveBeenCalledTimes(1);
    expect(effects.web).toHaveBeenCalledWith(payload);
    expect(effects.fetch).toHaveBeenCalledTimes(1);
    const [url, options] = effects.fetch.mock.calls[0];
    expect(url).toBe("https://exp.host/--/api/v2/push/send");
    expect(JSON.parse(options.body)).toEqual([{
      to: "ExponentPushToken[offline-secret]", sound: "default",
      title: payload.title, body: entry.body, data: dataFor(entry.date),
    }]);
    expect(effects.create).not.toHaveBeenCalled();
    expect(effects.update).toHaveBeenCalledWith(-Number(entry.date.replace(/-/g, "")), { sentSuccess: 2, sentFailed: 0 });
  });
});

describe("Berliner Datum und frühester Versand (offline)", () => {
  it.each([
    ["2026-12-04T22:59:59.999Z", "2026-12-04"],
    ["2026-12-04T23:00:00.000Z", "2026-12-05"],
    ["2026-12-31T22:59:59.999Z", "2026-12-31"],
    ["2026-12-31T23:00:00.000Z", "2027-01-01"],
    ["2027-01-31T22:59:59.999Z", "2027-01-31"],
    ["2027-01-31T23:00:00.000Z", "2027-02-01"],
    ["2027-03-28T21:59:59.999Z", "2027-03-28"],
    ["2027-03-28T22:00:00.000Z", "2027-03-29"],
    ["2027-10-31T22:59:59.999Z", "2027-10-31"],
    ["2027-10-31T23:00:00.000Z", "2027-11-01"],
  ])("nutzt Berlin statt Serverdatum: %s → %s", (timestamp, date) => {
    const now = new Date(timestamp);
    expect(getBerlinDateKey(now)).toBe(date);
    expect(getDailyImpulsePushPayload(now).data.date).toBe(date);
  });
  it.each([
    "2026-12-04T06:00:00Z", "2026-12-04T22:59:59Z",
    "2026-12-04T23:00:00Z", "2026-12-05T05:59:59.999Z",
    "2026-12-11T05:59:59.999Z", "2027-01-13T05:59:59.999Z",
    "2027-03-28T04:59:59.999Z", "2027-10-31T05:59:59.999Z",
  ])("sperrt jedes direkte/testartige Senden vor Startdatum bzw. 07:00: %s", async timestamp => {
    vi.setSystemTime(new Date(timestamp));
    await sendDailyImpulsPush();
    expect(effects.claim).not.toHaveBeenCalled();
    expect(effects.tokens).not.toHaveBeenCalled();
    expect(effects.web).not.toHaveBeenCalled();
    expect(effects.fetch).not.toHaveBeenCalled();
  });
  it.each(["2026-12-05T06:00:00Z", "2027-03-28T05:00:00Z", "2027-10-31T06:00:00Z"])("erlaubt 07:00 auch bei Sommer-/Winterzeit: %s", async timestamp => {
    vi.setSystemTime(new Date(timestamp));
    await sendDailyImpulsPush();
    expect(effects.web).toHaveBeenCalledTimes(1);
  });
  it("Timerstart sendet nichts sofort und morgens erst auf dem bestehenden Minutentick", async () => {
    vi.setSystemTime(new Date("2026-12-05T05:58:00Z"));
    startDailyPushCron();
    expect(effects.claim).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(effects.claim).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(effects.claim).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(60_000 * 10);
    expect(effects.claim).toHaveBeenCalledTimes(1);
    expect(effects.portal).not.toHaveBeenCalled();
    expect(effects.moon).not.toHaveBeenCalled();
  });
  it("holt nach Neustart nur den aktuellen Tag ab 07:00 nach und claimt nicht doppelt", async () => {
    vi.setSystemTime(new Date("2026-12-05T08:32:00Z"));
    startDailyPushCron();
    expect(effects.web).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(effects.web).toHaveBeenCalledTimes(1);
    vi.clearAllTimers();
    startDailyPushCron();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(effects.web).toHaveBeenCalledTimes(1);
    vi.setSystemTime(new Date("2026-12-06T06:00:00Z"));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(effects.web).toHaveBeenCalledTimes(2);
  });
  it("bestehender 19-Uhr-Timer ruft Portaltag und Mond weiter auf", async () => {
    vi.setSystemTime(new Date("2026-12-05T17:59:00Z"));
    effects.portal.mockResolvedValue(undefined);
    effects.moon.mockResolvedValue(undefined);
    startDailyPushCron();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(effects.portal).toHaveBeenCalledTimes(1);
    expect(effects.moon).toHaveBeenCalledTimes(1);
  });
});

describe("At-most-once, Empfängerkanäle und Fehler ohne echten Versand", () => {
  it("reserviert atomar vor beiden Transporten bei parallelen Aufrufen", async () => {
    await Promise.all(Array.from({ length: 20 }, () => sendDailyImpulsPush()));
    expect(effects.web).toHaveBeenCalledTimes(1);
    expect(effects.fetch).toHaveBeenCalledTimes(1);
    expect(effects.claim.mock.invocationCallOrder[0]).toBeLessThan(effects.web.mock.invocationCallOrder[0]);
    expect(effects.claim.mock.invocationCallOrder[0]).toBeLessThan(effects.fetch.mock.invocationCallOrder[0]);
  });
  it("Web-only-Abos erhalten den Impuls auch bei null nativen Tokens", async () => {
    effects.tokens.mockResolvedValue([]);
    effects.web.mockResolvedValue({ sent: 3, failed: 1 });
    await sendDailyImpulsPush();
    expect(effects.web).toHaveBeenCalledTimes(1);
    expect(effects.fetch).not.toHaveBeenCalled();
    expect(effects.update).toHaveBeenCalledWith(-20261205, { sentSuccess: 3, sentFailed: 1 });
  });
  it("Claim-Duplikat überspringt sämtliche Empfängerabfragen und Transporte", async () => {
    effects.claim.mockResolvedValue(null);
    await sendDailyImpulsPush();
    expect(effects.tokens).not.toHaveBeenCalled();
    expect(effects.web).not.toHaveBeenCalled();
    expect(effects.fetch).not.toHaveBeenCalled();
  });
  it("Claim-/DB-Fehler schlägt vor jedem Transport geschlossen fehl", async () => {
    effects.claim.mockRejectedValue(new Error("private-db-secret"));
    await sendDailyImpulsPush();
    expect(effects.web).not.toHaveBeenCalled();
    expect(effects.fetch).not.toHaveBeenCalled();
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("private-db-secret");
  });
  it("nativer Timeout führt nicht zu Claimfreigabe oder zweitem Versand", async () => {
    effects.fetch.mockRejectedValue(new Error("ExponentPushToken[offline-secret]"));
    await sendDailyImpulsPush();
    await sendDailyImpulsPush();
    expect(effects.fetch).toHaveBeenCalledTimes(1);
    expect(effects.web).toHaveBeenCalledTimes(1);
    expect(effects.claimedDates.has("2026-12-05")).toBe(true);
    expect(effects.update).toHaveBeenCalledWith(-20261205, { sentSuccess: 1, sentFailed: 1 });
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("offline-secret");
  });
  it("Web-Transportfehler blockiert Native nicht und wird niemals ungeprüft wiederholt", async () => {
    effects.web.mockRejectedValue(new Error("private-endpoint-secret"));
    await sendDailyImpulsPush();
    await sendDailyImpulsPush();
    expect(effects.web).toHaveBeenCalledTimes(1);
    expect(effects.fetch).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("private-endpoint-secret");
  });
  it("native Empfängerabfrage kann fehlschlagen, Web-only wird dennoch erreicht", async () => {
    effects.tokens.mockRejectedValue(new Error("private-token-secret"));
    await sendDailyImpulsPush();
    expect(effects.web).toHaveBeenCalledTimes(1);
    expect(effects.fetch).not.toHaveBeenCalled();
  });
  it("fehlgeschlagene Statistikaktualisierung gibt den Claim nicht frei", async () => {
    effects.update.mockRejectedValue(new Error("private-statistics-secret"));
    await sendDailyImpulsPush();
    await sendDailyImpulsPush();
    expect(effects.fetch).toHaveBeenCalledTimes(1);
    expect(effects.web).toHaveBeenCalledTimes(1);
    expect(effects.claimedDates.has("2026-12-05")).toBe(true);
  });
  it("deaktiviert ungültige Tokens ohne Tokenfragmente im Log", async () => {
    effects.fetch.mockResolvedValue({ ok: true, json: async () => ({ data: [{ status: "error", details: { error: "DeviceNotRegistered" } }] }) });
    await sendDailyImpulsPush();
    expect(effects.deactivate).toHaveBeenCalledWith("ExponentPushToken[offline-secret]");
    const logs = JSON.stringify([...vi.mocked(console.log).mock.calls, ...vi.mocked(console.error).mock.calls]);
    expect(logs).not.toContain("offline-secret");
    expect(logs).not.toContain("ExponentPushToken");
  });
  it("sendet 201 native Geräte einmalig in 100/100/1-Chunks", async () => {
    effects.tokens.mockResolvedValue(Array.from({ length: 201 }, (_, i) => ({ token: `offline-token-${i}` })));
    effects.fetch.mockImplementation(async (_url, options) => ({ ok: true, json: async () => ({ data: JSON.parse(options.body).map(() => ({ status: "ok" })) }) }));
    await sendDailyImpulsPush();
    expect(effects.fetch).toHaveBeenCalledTimes(3);
    expect(effects.fetch.mock.calls.map(([, options]) => JSON.parse(options.body).length)).toEqual([100, 100, 1]);
    expect(effects.update).toHaveBeenCalledWith(-20261205, { sentSuccess: 202, sentFailed: 0 });
  });
  it("HTTP-Fehler zählt als gescheitert, ohne erneutes Request", async () => {
    effects.fetch.mockResolvedValue({ ok: false, status: 503 });
    await sendDailyImpulsPush();
    await sendDailyImpulsPush();
    expect(effects.fetch).toHaveBeenCalledTimes(1);
    expect(effects.update).toHaveBeenCalledWith(-20261205, { sentSuccess: 1, sentFailed: 1 });
  });
});
