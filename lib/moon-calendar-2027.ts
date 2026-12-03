import source from '../data/moon-calendar-2027.json';
import { RITUALE_2026, type Ritual } from '../data/rituale-kalender';

export const CALENDAR_TIME_ZONE = 'Europe/Berlin';
export const CALENDAR_YEAR = 2027;
export const CALENDAR_NOTICE_2027 = source.hinweis;
export type CalendarDate2027 = `${number}-${number}-${number}`;
export type MoonRitualPhase2027 = 'Neumond' | 'Vollmond';
export type QuarterPhase2027 = 'Erstes Viertel' | 'Letztes Viertel';
export type FourSteps2027 = readonly [string, string, string, string];
export interface CalendarProduct2027 { readonly name: string; readonly link: string }

/** Small, stable contract for the home screen. Quarters never implement this contract. */
export interface CalendarRitual2027 {
  readonly id: string;
  readonly datum: CalendarDate2027;
  readonly titel: string;
  readonly phase?: string;
  readonly worum?: string;
}
interface MoonEventBase2027 {
  readonly id: string;
  readonly datum: CalendarDate2027;
  readonly uhrzeit: string;
  readonly zeichen: string;
}
export interface MoonRitual2027 extends MoonEventBase2027, CalendarRitual2027 {
  readonly kind: 'mondritual';
  readonly phase: MoonRitualPhase2027;
  readonly worum: string;
  readonly im_set_enthalten: readonly string[];
  readonly ausserdem: readonly string[];
  readonly dazu_passt: CalendarProduct2027;
  readonly schritte: FourSteps2027;
  readonly dein_satz: string;
  readonly passendes_set: CalendarProduct2027 & { readonly inhalt: string };
}
export interface QuarterImpulse2027 extends MoonEventBase2027 {
  readonly kind: 'impuls';
  readonly phase: QuarterPhase2027;
  readonly impuls: string;
}
export interface YearCircle2027 extends CalendarRitual2027 {
  readonly kind: 'jahreskreis';
  readonly name: string;
  readonly legacyRitualId?: string;
  /** The actual original object, not a rewritten ritual or a copied 2027 source. */
  readonly original?: Ritual;
}
export type MoonEvent2027 = MoonRitual2027 | QuarterImpulse2027;
export type CalendarEntry2027 = MoonEvent2027 | YearCircle2027;

const berlinFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: CALENDAR_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});
function validDate(date: Date): void {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) throw new RangeError('Ungültiges Datum.');
}
function berlinParts(date: Date) {
  validDate(date);
  const parts = berlinFormatter.formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find(part => part.type === type)?.value);
  return { year: value('year'), month: value('month'), day: value('day'), hour: value('hour'), minute: value('minute'), second: value('second') };
}
function civilParts(key: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) throw new RangeError('Datum muss YYYY-MM-DD sein.');
  const [year, month, day] = key.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (year < 1000 || date.getUTCFullYear() !== year || date.getUTCMonth() + 1 !== month || date.getUTCDate() !== day) throw new RangeError('Ungültiger Kalendertag.');
  return { year, month, day };
}
const pad = (value: number) => String(value).padStart(2, '0');
export function berlinDateKey(date: Date): CalendarDate2027 {
  const { year, month, day } = berlinParts(date);
  return `${year}-${pad(month)}-${pad(day)}` as CalendarDate2027;
}
/** Civil-day arithmetic, never an addition of 24 elapsed hours. Works across DST and years. */
export function addCalendarDays(key: string, days: number): CalendarDate2027 {
  const { year, month, day } = civilParts(key);
  if (!Number.isSafeInteger(days)) throw new RangeError('Tage müssen ganzzahlig sein.');
  const result = new Date(Date.UTC(year, month - 1, day + days));
  if (!Number.isFinite(result.getTime()) || result.getUTCFullYear() < 1000 || result.getUTCFullYear() > 9999) throw new RangeError('Datum außerhalb des unterstützten Bereichs.');
  return `${result.getUTCFullYear()}-${pad(result.getUTCMonth() + 1)}-${pad(result.getUTCDate())}` as CalendarDate2027;
}
/** Berlin wall time -> instant. Rejects nonexistent DST times; repeated times select the earlier occurrence. */
export function berlinDateTime(key: string, time = '12:00'): Date {
  const { year, month, day } = civilParts(key);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new RangeError('Zeit muss HH:mm sein.');
  const [hour, minute] = time.split(':').map(Number);
  const wanted = Date.UTC(year, month - 1, day, hour, minute);
  const offsets = new Set<number>();
  for (const delta of [-36, 0, 36]) {
    const timestamp = wanted + delta * 60 * 60 * 1000;
    const p = berlinParts(new Date(timestamp));
    offsets.add(Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - timestamp);
  }
  const candidates = [...offsets].map(offset => new Date(wanted - offset)).filter(date => {
    const p = berlinParts(date);
    return p.year === year && p.month === month && p.day === day && p.hour === hour && p.minute === minute;
  }).sort((a, b) => a.getTime() - b.getTime());
  if (!candidates.length) throw new RangeError('Diese Berliner Ortszeit existiert nicht.');
  return candidates[0];
}
export function formatCalendarDate(key: string, includeYear = true): string {
  return berlinDateTime(key).toLocaleDateString('de-DE', {
    timeZone: CALENDAR_TIME_ZONE, day: 'numeric', month: 'long', ...(includeYear ? { year: 'numeric' as const } : {}),
  });
}
/** Presentation only. Never apply this to the new moon texts, which are verbatim. */
export function displayOriginalRitualText(text: string): string {
  return text.replace(/[ \t]*\b(?:19|20)\d{2}\b/g, match => Number(match.trim()) < CALENDAR_YEAR ? '' : match);
}

const ORIGINAL_YEAR_CIRCLE_IDS: Readonly<Record<string, string>> = Object.freeze({
  Imbolc: 'feb-1', Ostara: 'mar-3', Walpurgisnacht: 'apr-3', Beltane: 'mai-1',
  Litha: 'jun-2', Lughnasadh: 'aug-1', Mabon: 'sep-1', Samhain: 'okt-2', Yule: 'dez-1',
});

export const MOON_EVENTS_2027: readonly MoonEvent2027[] = Object.freeze(source.mond.map(entry => {
  civilParts(entry.datum);
  const base = { id: `mond-${entry.datum}`, datum: entry.datum as CalendarDate2027, uhrzeit: entry.uhrzeit, zeichen: entry.zeichen };
  if (entry.phase === 'Neumond' || entry.phase === 'Vollmond') {
    if (!entry.titel || !entry.worum || !entry.schritte || entry.schritte.length !== 4 || !entry.dein_satz || !entry.passendes_set || !entry.dazu_passt || !entry.im_set_enthalten || !entry.ausserdem) throw new Error(`Unvollständiges Originalritual: ${entry.datum}`);
    return Object.freeze({ ...base, kind: 'mondritual' as const, phase: entry.phase, titel: entry.titel,
      worum: entry.worum, im_set_enthalten: Object.freeze([...entry.im_set_enthalten]), ausserdem: Object.freeze([...entry.ausserdem]),
      dazu_passt: Object.freeze({ ...entry.dazu_passt }), schritte: Object.freeze([...entry.schritte]) as FourSteps2027,
      dein_satz: entry.dein_satz, passendes_set: Object.freeze({ ...entry.passendes_set }),
    });
  }
  if ((entry.phase !== 'Erstes Viertel' && entry.phase !== 'Letztes Viertel') || !entry.impuls) throw new Error(`Unbekannter Mondimpuls: ${entry.datum}`);
  return Object.freeze({ ...base, kind: 'impuls' as const, phase: entry.phase, impuls: entry.impuls });
}));
export const YEAR_CIRCLE_2027: readonly YearCircle2027[] = Object.freeze(source.jahreskreis.map(entry => {
  civilParts(entry.datum);
  const legacyRitualId = ORIGINAL_YEAR_CIRCLE_IDS[entry.name];
  const original = RITUALE_2026.find(ritual => ritual.id === legacyRitualId && ritual.kategorie === 'Jahreskreis');
  return Object.freeze({ kind: 'jahreskreis' as const, id: `jahreskreis-${entry.datum}`, datum: entry.datum as CalendarDate2027,
    name: entry.name, titel: original?.titel ?? entry.name, worum: original?.kurz, legacyRitualId: original?.id, original,
  });
}));
export const CALENDAR_ENTRIES_2027: readonly CalendarEntry2027[] = Object.freeze(
  [...MOON_EVENTS_2027, ...YEAR_CIRCLE_2027].sort((a, b) => a.datum.localeCompare(b.datum) || a.id.localeCompare(b.id)),
);
export const MOON_RITUALS_2027 = Object.freeze(MOON_EVENTS_2027.filter((entry): entry is MoonRitual2027 => entry.kind === 'mondritual'));
export const MOON_CALENDAR_2027 = Object.freeze({ jahr: CALENDAR_YEAR, zeitzone: CALENDAR_TIME_ZONE, hinweis: CALENDAR_NOTICE_2027, mond: MOON_EVENTS_2027, jahreskreis: YEAR_CIRCLE_2027 });

export function calendarEntryTitle(entry: CalendarEntry2027): string {
  return entry.kind === 'impuls' ? entry.phase : entry.titel;
}
export function getCalendarEntry2027(id: string): CalendarEntry2027 | null {
  return CALENDAR_ENTRIES_2027.find(entry => entry.id === id) ?? null;
}
export function getMoonEvent2027(day: Date | string): MoonEvent2027 | null {
  const key = typeof day === 'string' ? day : berlinDateKey(day);
  civilParts(key);
  return MOON_EVENTS_2027.find(entry => entry.datum === key) ?? null;
}
/** Home integration: authoritative file event on the Berlin civil day. */
export function getMoonEvent2027ForDate(now: Date): MoonEvent2027 | null {
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) return null;
  return getMoonEvent2027(now);
}
/**
 * Three BERLIN CALENDAR days before, through the complete event day (not 72 hours).
 * No quarter impulses, missing originals, or dates before today's Berlin key.
 * On the event day the ritual remains available after the supplied phase time.
 */
export function getUpcomingRitual2027(now: Date): CalendarRitual2027 | null {
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) return null;
  const today = berlinDateKey(now);
  return CALENDAR_ENTRIES_2027.find(entry => entry.kind !== 'impuls'
    && (entry.kind !== 'jahreskreis' || !!entry.original)
    && entry.datum >= today && addCalendarDays(entry.datum, -3) <= today) as CalendarRitual2027 | undefined ?? null;
}
