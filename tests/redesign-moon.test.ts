import { afterEach, describe, expect, it, vi } from "vitest";
import {
  Body, EclipticGeoMoon, Illumination, MoonPhase as AstronomyMoonPhase,
} from "astronomy-engine";
import * as moon from "../lib/moon-phase";
import { MOON_PHASES as ORIGINAL_MOON_PHASES } from "../legacy/redesign-2026-12/lib/moon-phase";
import { getRitualForMoon } from "../lib/moon-ritual";
import { RITUALE_2026 } from "../data/rituale-kalender";

const berlinKey = (date: Date) => date.toLocaleDateString("en-CA", {
  timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit",
});
const date = (value: string) => new Date(value);
const hour = 60 * 60 * 1000;

afterEach(() => vi.useRealTimers());

describe("redesign: export and text compatibility (offline)", () => {
  it("retains every runtime export and the complete German MOON_PHASES data", () => {
    expect(Object.keys(moon).sort()).toEqual([
      "MOON_PHASES", "formatMondDatum", "getCurrentMoonPhase", "getExakteHauptphasen",
      "getExaktePhaseForDate", "getMoonCalendar", "getMoonDirection", "getMoonEmoji",
      "getMoonIllumination", "getMoonPhaseForDate", "getMoonZodiac", "getNextExaktePhasen",
      "getNextNeumond", "getNextNeumondFromDate", "getNextVollmond", "getNextVollmondFromDate", "isMoonWaxing",
    ].sort());
    expect(moon.MOON_PHASES).toEqual(ORIGINAL_MOON_PHASES);
    const phase: moon.MoonPhase = moon.getMoonPhaseForDate(date("2027-01-07T12:00:00Z"));
    const exact: moon.ExaktePhase | null = moon.getExaktePhaseForDate(date("2027-01-07T12:00:00Z"));
    expect(phase.name).toBe(exact?.name);
  });

  it("does not mutate input dates or the original phase templates", () => {
    const input = date("2027-01-07T12:00:00Z");
    const timestamp = input.getTime();
    moon.getMoonCalendar(input);
    moon.getNextExaktePhasen(input);
    const phase = moon.getMoonPhaseForDate(input);
    phase.description = "test mutation";
    expect(input.getTime()).toBe(timestamp);
    expect(moon.MOON_PHASES).toEqual(ORIGINAL_MOON_PHASES);
  });
});

describe("redesign: real lunar events independent of year", () => {
  it.each([
    ["2026-12-09", "Neumond", "2026-12-09T00:52:00Z", "Schütze"],
    ["2026-12-24", "Vollmond", "2026-12-24T01:28:00Z", "Krebs"],
    ["2027-01-07", "Neumond", "2027-01-07T20:25:00Z", "Steinbock"],
    ["2027-01-22", "Vollmond", "2027-01-22T12:17:00Z", "Löwe"],
  ])("classifies %s as %s on its Berlin day", (day, name, referenceTime, zodiac) => {
    const input = date(`${day}T12:00:00+01:00`);
    const event = moon.getExaktePhaseForDate(input);
    expect(event?.name).toBe(name);
    expect(berlinKey(event!.datum)).toBe(day);
    expect(Math.abs(event!.datum.getTime() - date(referenceTime).getTime())).toBeLessThan(4 * 60 * 1000);
    expect(moon.getMoonPhaseForDate(input).name).toBe(name);
    expect(moon.getMoonZodiac(event!.datum).name).toBe(zodiac);
    const illumination = moon.getMoonIllumination(event!.datum);
    expect(name === "Neumond" ? illumination < 1 : illumination > 99).toBe(true);
  });

  it.each([2024, 2026, 2027, 2028, 2035, 2050])("enumerates every main phase for %i", year => {
    const events = moon.getExakteHauptphasen(year);
    expect(events.length).toBeGreaterThanOrEqual(48);
    expect(events.length).toBeLessThanOrEqual(51);
    for (const [index, event] of events.entries()) {
      expect(berlinKey(event.datum).startsWith(`${year}-`)).toBe(true);
      const expectedAngle = ["Neumond", "Erstes Viertel", "Vollmond", "Letztes Viertel"].indexOf(event.name) * 90;
      const angle = AstronomyMoonPhase(event.datum);
      const error = Math.abs(((angle - expectedAngle + 540) % 360) - 180);
      expect(error).toBeLessThan(0.001);
      if (index > 0) expect(event.datum.getTime()).toBeGreaterThan(events[index - 1].datum.getTime());
    }
  });

  it("does not leak mutable dates from the ephemeris cache", () => {
    const first = moon.getExakteHauptphasen(2027)[0];
    const timestamp = first.datum.getTime();
    first.datum.setFullYear(1900);
    expect(moon.getExakteHauptphasen(2027)[0].datum.getTime()).toBe(timestamp);
    const exact = moon.getExaktePhaseForDate(date("2027-01-07T12:00:00Z"))!;
    exact.datum.setFullYear(1900);
    expect(moon.getExaktePhaseForDate(date("2027-01-07T12:00:00Z"))!.datum.getUTCFullYear()).toBe(2027);
  });

  it("finds future new/full moons after the old table ends", () => {
    expect(berlinKey(moon.getNextNeumondFromDate(date("2026-12-31T12:00:00Z")))).toBe("2027-01-07");
    expect(berlinKey(moon.getNextVollmondFromDate(date("2026-12-31T12:00:00Z")))).toBe("2027-01-22");
    const next = moon.getNextNeumondFromDate(date("2030-12-31T12:00:00Z"));
    expect(next.getTime()).toBeGreaterThan(date("2030-12-31T12:00:00Z").getTime());
  });

  it("next means strictly future, including at an exact event", () => {
    for (const search of [moon.getNextNeumondFromDate, moon.getNextVollmondFromDate]) {
      const first = search(date("2027-01-01T00:00:00Z"));
      const second = search(first);
      expect(second.getTime() - first.getTime()).toBeGreaterThan(27 * 24 * hour);
    }
  });

  it("enumerates requested future quarters over multiple year boundaries", () => {
    const from = date("2026-12-24T12:00:00Z");
    const events = moon.getNextExaktePhasen(from, 110);
    expect(events).toHaveLength(110);
    expect(events[0].name).toBe("Letztes Viertel");
    expect(events.at(-1)!.datum.getUTCFullYear()).toBeGreaterThanOrEqual(2029);
    expect(events.every((event, i) => event.datum > (i ? events[i - 1].datum : from))).toBe(true);
    expect(moon.getNextExaktePhasen(from, 0)).toEqual([]);
    expect(moon.getNextExaktePhasen(from)).toHaveLength(8);
  });

  it("all no-argument helpers use the current Berlin year, including January", () => {
    vi.useFakeTimers();
    vi.setSystemTime(date("2027-01-01T12:00:00Z"));
    expect(moon.getExakteHauptphasen().every(p => berlinKey(p.datum).startsWith("2027-"))).toBe(true);
    expect(berlinKey(moon.getNextNeumond())).toBe("2027-01-07");
    expect(berlinKey(moon.getNextVollmond())).toBe("2027-01-22");
    expect(moon.getCurrentMoonPhase()).toEqual(moon.getMoonPhaseForDate(new Date()));
    expect(berlinKey(moon.getMoonCalendar()[0].date)).toBe("2027-01-01");
    vi.setSystemTime(date("2026-12-31T23:30:00Z"));
    expect(berlinKey(moon.getExakteHauptphasen()[0].datum).startsWith("2027-")).toBe(true);
  });
});

describe("redesign: Europe/Berlin calendar boundaries and DST", () => {
  it("uses June 30 for the full moon that occurs June 29 in UTC", () => {
    expect(moon.getExaktePhaseForDate(date("2026-06-29T21:59:59.999Z"))).toBeNull();
    expect(moon.getMoonPhaseForDate(date("2026-06-29T21:59:59.999Z")).name).not.toBe("Vollmond");
    expect(moon.getExaktePhaseForDate(date("2026-06-29T22:00:00Z"))?.name).toBe("Vollmond");
    expect(moon.getExaktePhaseForDate(date("2026-06-30T21:59:59.999Z"))?.name).toBe("Vollmond");
    expect(moon.getExaktePhaseForDate(date("2026-06-30T22:00:00Z"))).toBeNull();
  });

  it("does not label neighboring dates as new/full moon via a ±24h window", () => {
    expect(moon.getExaktePhaseForDate(date("2026-12-08T22:59:59.999Z"))).toBeNull();
    expect(moon.getExaktePhaseForDate(date("2026-12-08T23:00:00Z"))?.name).toBe("Neumond");
    expect(moon.getExaktePhaseForDate(date("2026-12-09T22:59:59.999Z"))?.name).toBe("Neumond");
    expect(moon.getExaktePhaseForDate(date("2026-12-09T23:00:00Z"))).toBeNull();
    expect(moon.getMoonPhaseForDate(date("2026-12-23T12:00:00Z")).name).not.toBe("Vollmond");
    expect(moon.getMoonPhaseForDate(date("2026-12-25T12:00:00Z")).name).not.toBe("Vollmond");
  });

  it.each([
    ["2027-03-20T12:00:00Z", 23], ["2027-10-20T12:00:00Z", 25],
  ])("keeps 30 consecutive Berlin calendar days across DST from %s", (start, transitionHours) => {
    const entries = moon.getMoonCalendar(date(start));
    expect(entries).toHaveLength(30);
    expect(new Set(entries.map(e => berlinKey(e.date))).size).toBe(30);
    const intervals = entries.slice(1).map((e, i) => (e.date.getTime() - entries[i].date.getTime()) / hour);
    expect(intervals).toContain(transitionHours);
    expect(intervals.every(value => value === 24 || value === transitionHours)).toBe(true);
    for (const entry of entries) {
      expect(entry.date.toLocaleTimeString("en-GB", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" })).toBe("12:00");
      expect(entry.phase).toEqual(moon.getMoonPhaseForDate(entry.date));
    }
  });

  it("formats Berlin time rather than the host timezone in summer and winter", () => {
    expect(moon.formatMondDatum(date("2026-06-29T23:57:00Z"))).toContain("30. Juni 2026");
    expect(moon.formatMondDatum(date("2026-06-29T23:57:00Z"))).toContain("01:57");
    expect(moon.formatMondDatum(date("2027-01-07T20:25:00Z"))).toContain("21:25");
  });
});

describe("redesign: instantaneous lunar geometry", () => {
  it.each(["2025-06-01T12:00:00Z", "2027-01-15T20:35:00Z", "2035-08-10T03:00:00Z"])("uses physical illumination and elongation at %s", value => {
    const input = date(value);
    const illumination = Math.round(Illumination(Body.Moon, input).phase_fraction * 100);
    expect(moon.getMoonIllumination(input)).toBe(illumination);
    expect(moon.getMoonPhaseForDate(input).illumination).toBe(illumination);
    expect(moon.isMoonWaxing(input)).toBe(AstronomyMoonPhase(input) < 180);
    expect(moon.getMoonEmoji(input)).toBe(moon.getMoonPhaseForDate(input).emoji);
  });

  it("does not derive waxing/waning from a calendar label", () => {
    const full = moon.getNextVollmondFromDate(date("2027-01-01"));
    const before = new Date(full.getTime() - hour);
    const after = new Date(full.getTime() + hour);
    expect(moon.getMoonPhaseForDate(before).name).toBe("Vollmond");
    expect(moon.getMoonPhaseForDate(after).name).toBe("Vollmond");
    expect(moon.isMoonWaxing(before)).toBe(true);
    expect(moon.isMoonWaxing(after)).toBe(false);
  });

  it("computes real tropical ecliptic longitude instead of the nearest main-phase lookup", () => {
    const signs = ["Widder", "Stier", "Zwillinge", "Krebs", "Löwe", "Jungfrau", "Waage", "Skorpion", "Schütze", "Steinbock", "Wassermann", "Fische"];
    for (const value of ["2020-01-01", "2026-12-22", "2027-01-07", "2040-06-14"]) {
      const input = date(value);
      expect(moon.getMoonZodiac(input).name).toBe(signs[Math.floor(EclipticGeoMoon(input).lon / 30)]);
    }
    expect(moon.getMoonZodiac(date("2026-12-22T01:28:00Z")).name).not.toBe("Krebs");
    expect(moon.getMoonZodiac(date("2026-12-24T01:28:00Z")).name).toBe("Krebs");
  });

  it("returns both real declination directions within a lunar month", () => {
    const directions = new Set(Array.from({ length: 28 }, (_, i) => moon.getMoonDirection(date(`2027-01-${String(i + 1).padStart(2, "0")}T12:00:00Z`))));
    expect(directions).toEqual(new Set(["aufsteigend", "absteigend"]));
  });
});

describe("redesign: existing rituals only, no recycled eclipses", () => {
  it.each([
    ["2026-12-09T12:00:00Z", "dez-3"], ["2026-12-24T12:00:00Z", "dez-2"],
    ["2027-01-07T12:00:00Z", "apr-2"], ["2027-01-22T12:00:00Z", "mai-5"],
    ["2027-01-11T12:00:00Z", "mar-4"], ["2027-01-26T12:00:00Z", "mai-5"],
    ["2035-01-10T12:00:00Z", "mar-4"],
  ])("returns an original ritual object or null at %s", (value, id) => {
    const ritual = getRitualForMoon(date(value));
    expect(ritual === null || RITUALE_2026.includes(ritual)).toBe(true);
    expect(ritual).toBe(RITUALE_2026.find(r => r.id === id));
  });

  it.each(["2026-02-17T12:00:00Z", "2026-03-03T12:00:00Z", "2026-08-28T12:00:00Z", "2027-02-06T12:00:00Z", "2027-02-21T12:00:00Z"])("never reuses an eclipse ritual at %s", value => {
    const ritual = getRitualForMoon(date(value));
    expect(ritual).not.toBeNull();
    expect(["feb-2", "mar-1", "aug-4"]).not.toContain(ritual!.id);
    expect(JSON.stringify(ritual)).not.toMatch(/finsternis|blutmond|eclipse/i);
  });

  it("uses full Berlin original dates, not the UTC date or the month/day alone", () => {
    expect(getRitualForMoon(date("2026-12-08T23:30:00Z"))?.id).toBe("dez-3");
    const ritual = getRitualForMoon(date("2027-12-09T12:00:00Z"));
    expect(ritual?.id).not.toBe("dez-3");
  });

  it("does not invent, rewrite, or mutate texts/dates in any phase", () => {
    const snapshot = JSON.stringify(RITUALE_2026);
    for (let day = 1; day <= 30; day++) {
      const ritual = getRitualForMoon(date(`2027-01-${String(day).padStart(2, "0")}T12:00:00Z`));
      expect(ritual === null || RITUALE_2026.includes(ritual)).toBe(true);
      if (ritual) expect(["apr-2", "mar-4", "mai-5"]).toContain(ritual.id);
    }
    expect(JSON.stringify(RITUALE_2026)).toBe(snapshot);
  });

  it("returns null if the reviewed generic ritual is missing", () => {
    const index = RITUALE_2026.findIndex(r => r.id === "apr-2");
    const [removed] = RITUALE_2026.splice(index, 1);
    try { expect(getRitualForMoon(date("2027-01-07T12:00:00Z"))).toBeNull(); }
    finally { RITUALE_2026.splice(index, 0, removed); }
  });
});

describe("redesign: invalid inputs are explicit", () => {
  it("rejects invalid astronomical dates, counts, and years; rituals return null", () => {
    const invalid = new Date(NaN);
    for (const fn of [moon.getMoonPhaseForDate, moon.getMoonIllumination, moon.getMoonZodiac,
      moon.getMoonDirection, moon.isMoonWaxing, moon.getExaktePhaseForDate, moon.getMoonCalendar,
      moon.getNextNeumondFromDate, moon.getNextVollmondFromDate, moon.formatMondDatum]) {
      expect(() => fn(invalid)).toThrow(RangeError);
    }
    expect(getRitualForMoon(invalid)).toBeNull();
    for (const count of [-1, 1.5, NaN, Infinity]) {
      expect(() => moon.getNextExaktePhasen(new Date(), count)).toThrow(RangeError);
    }
    expect(() => moon.getExakteHauptphasen(NaN)).toThrow(RangeError);
  });
});
