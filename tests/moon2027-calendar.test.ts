import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import raw from '../data/moon-calendar-2027.json';
import { RITUALE_2026 } from '../data/rituale-kalender';
import {
  CALENDAR_ENTRIES_2027, CALENDAR_NOTICE_2027, CALENDAR_TIME_ZONE, MOON_CALENDAR_2027,
  MOON_EVENTS_2027, MOON_RITUALS_2027, YEAR_CIRCLE_2027, addCalendarDays, berlinDateKey,
  berlinDateTime, calendarEntryTitle, displayOriginalRitualText, formatCalendarDate,
  getCalendarEntry2027, getMoonEvent2027, getMoonEvent2027ForDate, getUpcomingRitual2027,
} from '../lib/moon-calendar-2027';

const file = (path: string) => readFileSync(path, 'utf8');
const sha256 = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
const timeAtBerlin = (date: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: CALENDAR_TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date);

describe('2027: gelieferte Quelle, Vollständigkeit und Worttreue', () => {
  it('retains the delivered bytes and the unmodified original ritual file', () => {
    expect(sha256(readFileSync('data/moon-calendar-2027.json'))).toBe('0182818da191c51c5e6fafa868043dad4246434ef073a9904bb3f67e55a38870');
    const delivery = '/home/ubuntu/moon-2027-input/Mondkalender 2027.json';
    if (existsSync(delivery)) expect(readFileSync('data/moon-calendar-2027.json').equals(readFileSync(delivery))).toBe(true);
    expect(sha256(readFileSync('data/rituale-kalender.ts'))).toBe('b321e7ebf0d9ba7bb9c06031e494122d60a9521cb5fe7f1dcbf01a0d369becd5');
  });
  it('exposes every one of the 49 moon events and nine year-circle dates with unique IDs', () => {
    expect(MOON_EVENTS_2027).toHaveLength(49);
    expect(YEAR_CIRCLE_2027).toHaveLength(9);
    expect(CALENDAR_ENTRIES_2027).toHaveLength(58);
    expect(MOON_RITUALS_2027).toHaveLength(25);
    expect(MOON_EVENTS_2027.filter(entry => entry.kind === 'impuls')).toHaveLength(24);
    expect(new Set(CALENDAR_ENTRIES_2027.map(entry => entry.id)).size).toBe(58);
    expect(MOON_CALENDAR_2027.jahr).toBe(raw.jahr);
    expect(MOON_CALENDAR_2027.zeitzone).toBe(raw.zeitzone);
    expect(CALENDAR_NOTICE_2027).toBe(raw.hinweis);
    expect(Object.isFrozen(MOON_EVENTS_2027)).toBe(true);
  });
  it.each(raw.mond)('preserves all original content for $datum, including every step', entry => {
    const mapped = getMoonEvent2027(entry.datum)!;
    expect(mapped).not.toBeNull();
    expect(mapped.id).toBe(`mond-${entry.datum}`);
    expect(mapped.datum).toBe(entry.datum);
    expect(mapped.phase).toBe(entry.phase);
    expect(mapped.uhrzeit).toBe(entry.uhrzeit);
    expect(mapped.zeichen).toBe(entry.zeichen);
    expect(getCalendarEntry2027(mapped.id)).toBe(mapped);
    if (mapped.kind === 'mondritual') {
      expect(mapped.titel).toBe(entry.titel);
      expect(mapped.worum).toBe(entry.worum);
      expect(mapped.schritte).toHaveLength(4);
      expect(mapped.schritte).toEqual(entry.schritte);
      expect(mapped.dein_satz).toBe(entry.dein_satz);
      expect(mapped.im_set_enthalten).toEqual(entry.im_set_enthalten);
      expect(mapped.ausserdem).toEqual(entry.ausserdem);
      expect(mapped.passendes_set).toEqual(entry.passendes_set);
      expect(mapped.dazu_passt).toEqual(entry.dazu_passt);
      expect(Object.isFrozen(mapped.schritte)).toBe(true);
      expect(calendarEntryTitle(mapped)).toBe(entry.titel);
    } else {
      expect(mapped.impuls).toBe(entry.impuls);
      expect(mapped).not.toHaveProperty('schritte');
      expect(mapped).not.toHaveProperty('passendes_set');
      expect(mapped).not.toHaveProperty('dazu_passt');
      expect(calendarEntryTitle(mapped)).toBe(entry.phase);
    }
  });
  it('keeps the intentionally supplied dates and signs, without replacing astronomy data globally', () => {
    expect(getMoonEvent2027('2027-04-21')).toMatchObject({ phase: 'Vollmond', zeichen: 'im Skorpion', uhrzeit: '00:27' });
    expect(getMoonEvent2027('2027-05-20')).toMatchObject({ phase: 'Vollmond', zeichen: 'im Skorpion' });
    expect(getMoonEvent2027('2027-12-27')).toMatchObject({ titel: 'Mein Jahr 2028', schritte: raw.mond.at(-1)!.schritte });
    expect(getMoonEvent2027('2026-12-27')).toBeNull();
    expect(getCalendarEntry2027('unknown')).toBeNull();
  });
});

describe('2027: belegte Original-Jahreskreisrituale, ausschließlich Darstellungsbereinigung', () => {
  it.each(raw.jahreskreis)('links $name to an existing original, retaining date $datum from the new file', entry => {
    const mapped = YEAR_CIRCLE_2027.find(ritual => ritual.name === entry.name)!;
    expect(mapped.datum).toBe(entry.datum);
    expect(mapped.id).toBe(`jahreskreis-${entry.datum}`);
    expect(mapped.original).toBe(RITUALE_2026.find(ritual => ritual.id === mapped.legacyRitualId));
    expect(mapped.original?.kategorie).toBe('Jahreskreis');
    expect(mapped.original?.titel).toContain(entry.name);
    expect(mapped.titel).toBe(mapped.original?.titel);
    expect(mapped.worum).toBe(mapped.original?.kurz);
  });
  it('does not mutate original source objects while showing a new event date', () => {
    const snapshot = JSON.stringify(RITUALE_2026);
    for (const entry of YEAR_CIRCLE_2027) {
      for (const section of entry.original!.abschnitte) displayOriginalRitualText(section.text);
      getUpcomingRitual2027(berlinDateTime(entry.datum));
    }
    expect(YEAR_CIRCLE_2027.find(entry => entry.name === 'Mabon')?.datum).toBe('2027-09-23');
    expect(YEAR_CIRCLE_2027.find(entry => entry.name === 'Mabon')?.original?.datum).toBe('22.9.2026');
    expect(YEAR_CIRCLE_2027.find(entry => entry.name === 'Yule')?.datum).toBe('2027-12-22');
    expect(YEAR_CIRCLE_2027.find(entry => entry.name === 'Yule')?.original?.datum).toBe('21.12.2026');
    expect(JSON.stringify(RITUALE_2026)).toBe(snapshot);
  });
  it('removes only older year numbers in display and retains other text, line breaks, 2027 and 2028', () => {
    expect(displayOriginalRitualText('Ritual am 17. Februar 2026 für dich.')).toBe('Ritual am 17. Februar für dich.');
    expect(displayOriginalRitualText('Mein Jahr 2028')).toBe('Mein Jahr 2028');
    expect(displayOriginalRitualText('2027 und 2028 bleiben.')).toBe('2027 und 2028 bleiben.');
    expect(displayOriginalRitualText('Zwei  Leerzeichen\nund Schritte.')).toBe('Zwei  Leerzeichen\nund Schritte.');
  });
});

describe('2027: Berliner Uhrzeiten unabhängig von Hostzeitzone, DST und UTC-Datum', () => {
  it.each(raw.mond)('round-trips date and exact source time for $datum $uhrzeit', entry => {
    const date = berlinDateTime(entry.datum, entry.uhrzeit);
    expect(berlinDateKey(date)).toBe(entry.datum);
    expect(timeAtBerlin(date)).toBe(entry.uhrzeit);
  });
  it.each([
    ['2027-01-07', '21:24', '2027-01-07T20:24:00.000Z'],
    ['2027-02-21', '00:23', '2027-02-20T23:23:00.000Z'],
    ['2027-03-30', '02:53', '2027-03-30T00:53:00.000Z'],
    ['2027-04-21', '00:27', '2027-04-20T22:27:00.000Z'],
    ['2027-10-29', '15:36', '2027-10-29T13:36:00.000Z'],
    ['2027-11-06', '09:00', '2027-11-06T08:00:00.000Z'],
  ])('converts %s %s to %s', (key, time, expected) => {
    expect(berlinDateTime(key, time).toISOString()).toBe(expected);
  });
  it('handles the spring gap, autumn repetition and 23/25-hour Berlin days explicitly', () => {
    expect(() => berlinDateTime('2027-03-28', '02:30')).toThrow(RangeError);
    expect(berlinDateTime('2027-10-31', '02:30').toISOString()).toBe('2027-10-31T00:30:00.000Z');
    expect((berlinDateTime('2027-03-29', '00:00').getTime() - berlinDateTime('2027-03-28', '00:00').getTime()) / 3600000).toBe(23);
    expect((berlinDateTime('2027-11-01', '00:00').getTime() - berlinDateTime('2027-10-31', '00:00').getTime()) / 3600000).toBe(25);
    expect(addCalendarDays('2027-03-27', 3)).toBe('2027-03-30');
    expect(addCalendarDays('2027-10-29', 3)).toBe('2027-11-01');
    expect(addCalendarDays('2027-12-31', 1)).toBe('2028-01-01');
    expect(addCalendarDays('2027-01-01', -1)).toBe('2026-12-31');
    expect(addCalendarDays('2028-03-01', -1)).toBe('2028-02-29');
  });
  it('recognizes supplied events for the whole Berlin day, not UTC day or event instant', () => {
    expect(getMoonEvent2027ForDate(new Date('2027-04-20T21:59:59.999Z'))).toBeNull();
    expect(getMoonEvent2027ForDate(new Date('2027-04-20T22:00:00Z'))?.datum).toBe('2027-04-21');
    expect(getMoonEvent2027ForDate(new Date('2027-04-21T21:59:59.999Z'))?.datum).toBe('2027-04-21');
    expect(getMoonEvent2027ForDate(new Date('2027-04-21T22:00:00Z'))).toBeNull();
    expect(berlinDateKey(new Date('2026-12-31T23:00:00Z'))).toBe('2027-01-01');
    expect(berlinDateKey(new Date('2027-12-31T23:00:00Z'))).toBe('2028-01-01');
    expect(formatCalendarDate('2027-04-21')).toBe('21. April 2027');
  });
  it('rejects invalid date/time inputs without silently rolling into another day', () => {
    for (const key of ['2027-02-29', '2027-13-01', '2027-2-01', 'bad']) expect(() => berlinDateTime(key)).toThrow(RangeError);
    for (const time of ['24:00', '12:60', '2:30', 'bad']) expect(() => berlinDateTime('2027-03-20', time)).toThrow(RangeError);
    expect(() => addCalendarDays('2027-03-20', 1.5)).toThrow(RangeError);
    expect(() => berlinDateKey(new Date(NaN))).toThrow(RangeError);
    expect(getUpcomingRitual2027(new Date(NaN))).toBeNull();
    expect(getMoonEvent2027ForDate(new Date(NaN))).toBeNull();
  });
});

describe('2027: drei Berliner Kalendertage Vorankündigung, keine vergangenen Ereignisse', () => {
  it.each([
    ['2027-01-03T22:59:59.999Z', null],
    ['2027-01-03T23:00:00Z', 'mond-2027-01-07'],
    ['2027-01-07T22:59:59.999Z', 'mond-2027-01-07'],
    ['2027-01-07T23:00:00Z', null],
    ['2027-01-15T12:00:00Z', null],
    ['2027-02-20T23:59:59Z', 'mond-2027-02-21'],
    ['2027-03-16T23:00:00Z', 'jahreskreis-2027-03-20'],
    ['2027-03-20T23:00:00Z', 'mond-2027-03-22'],
    ['2027-04-29T22:00:00Z', 'jahreskreis-2027-04-30'],
    ['2027-04-30T22:00:00Z', 'jahreskreis-2027-05-01'],
    ['2027-08-01T12:00:00Z', 'jahreskreis-2027-08-01'],
    ['2027-08-01T22:00:00Z', 'mond-2027-08-02'],
    ['2027-10-27T21:59:59.999Z', 'mond-2027-10-29'],
    ['2027-10-31T22:59:59.999Z', 'jahreskreis-2027-10-31'],
    ['2027-10-31T23:00:00Z', null],
    ['2027-12-18T23:00:00Z', 'jahreskreis-2027-12-22'],
    ['2027-12-26T23:00:00Z', 'mond-2027-12-27'],
    ['2027-12-27T23:00:00Z', null],
    ['2027-12-31T23:30:00Z', null],
    ['2026-12-31T23:30:00Z', null],
  ])('chooses only the chronologically next eligible ritual at %s', (timestamp, expected) => {
    const actual = getUpcomingRitual2027(new Date(timestamp));
    expect(actual?.id ?? null).toBe(expected);
  });
  it('exhaustively matches the civil-date window at every Berlin midnight/noon over the full year', () => {
    const eligible = CALENDAR_ENTRIES_2027.filter(entry => entry.kind === 'mondritual' || (entry.kind === 'jahreskreis' && entry.original));
    let day = '2026-12-28';
    while (day <= '2028-01-04') {
      for (const time of ['00:00', '12:00', '23:59']) {
        const now = berlinDateTime(day, time);
        const expected = eligible.find(entry => entry.datum >= day && entry.datum <= addCalendarDays(day, 3)) ?? null;
        const actual = getUpcomingRitual2027(now);
        expect(actual, `${day} ${time}`).toBe(expected);
        if (actual) {
          expect(actual.datum >= berlinDateKey(now)).toBe(true);
          expect(['Erstes Viertel', 'Letztes Viertel']).not.toContain(actual.phase);
        }
      }
      day = addCalendarDays(day, 1);
    }
  });
});

describe('2027: alle Detailrouten erreichbar, kein neuer Text oder Produkt bei Vierteln', () => {
  it('exports all 58 detail IDs and renders original text fields, four steps and root notice', () => {
    const detail = file('app/ritual-2027/[id].tsx');
    expect(detail).toContain('CALENDAR_ENTRIES_2027.map(entry => ({ id: entry.id }))');
    for (const fragment of ['entry.titel', 'entry.worum', 'entry.schritte.map', 'entry.dein_satz', 'entry.impuls', 'CALENDAR_NOTICE_2027', 'entry.original.abschnitte.map', 'entry.original.affirmation']) expect(detail).toContain(fragment);
    expect(detail).toContain("entry.kind === 'mondritual' && <RitualRecommendations setName={entry.passendes_set.name} accessoryName={entry.dazu_passt.name}");
    expect(detail).toContain('legacyRitualId={entry.legacyRitualId}');
    expect(detail).not.toMatch(/https?:\/\//);
    const moon = file('app/(tabs)/mond.tsx');
    const rituals = file('app/(tabs)/rituale.tsx');
    expect(moon).toContain("{ key: 'all', label: 'Alle 49' }");
    expect(moon).toContain('getMoonEvent2027(key)');
    expect(moon).toContain('MOON_EVENTS_2027.filter');
    expect(rituals).toContain('CALENDAR_ENTRIES_2027.filter');
    expect(rituals).toContain('useState(false)');
    expect(rituals).toContain('Nur Termine ab heute');
    for (const text of [detail, moon, rituals]) expect(text).not.toMatch(/fetch\(|requestPermission|setItem\(|trpc\./);
  });
});
