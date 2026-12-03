import {
  Body,
  EclipticGeoMoon,
  EquatorFromVector,
  GeoMoon,
  Illumination,
  MoonPhase as AstronomyMoonPhase,
  NextMoonQuarter,
  RotateVector,
  Rotation_EQJ_EQD,
  SearchMoonPhase,
  SearchMoonQuarter,
  type MoonQuarter,
} from "astronomy-engine";

export interface MoonPhase {
  name: string;
  emoji: string;
  description: string;
  energy: string;
  ritual: string;
  illumination: number; // 0-100
}

export const MOON_PHASES: MoonPhase[] = [
  {
    name: "Neumond",
    emoji: "🌑",
    description: "Zeit der Stille und des Neubeginns",
    energy: "Neue Intentionen setzen, Träume pflanzen",
    ritual: "Schreibe deine Wünsche und Intentionen für den neuen Zyklus auf.",
    illumination: 0,
  },
  {
    name: "Zunehmende Sichel",
    emoji: "🌒",
    description: "Erste Schritte und Aufbruch",
    energy: "Aktiv werden, erste Schritte wagen",
    ritual: "Beginne mit einem Projekt, das dir am Herzen liegt.",
    illumination: 25,
  },
  {
    name: "Erstes Viertel",
    emoji: "🌓",
    description: "Entscheidungen und Handlung",
    energy: "Entscheidungen treffen, Hindernisse überwinden",
    ritual: "Identifiziere, was dich aufhält, und handle.",
    illumination: 50,
  },
  {
    name: "Zunehmender Mond",
    emoji: "🌔",
    description: "Wachstum und Ausdehnung",
    energy: "Ausdehnen, wachsen, verfeinern",
    ritual: "Überprüfe deine Intentionen und passe sie an.",
    illumination: 75,
  },
  {
    name: "Vollmond",
    emoji: "🌕",
    description: "Fülle, Klarheit und Loslassen",
    energy: "Manifestation, Loslassen, Dankbarkeit",
    ritual: "Feiere deine Erfolge und lasse los, was nicht mehr dient.",
    illumination: 100,
  },
  {
    name: "Abnehmender Mond",
    emoji: "🌖",
    description: "Reflexion und Dankbarkeit",
    energy: "Reflektieren, loslassen, dankbar sein",
    ritual: "Schreibe auf, wofür du dankbar bist.",
    illumination: 75,
  },
  {
    name: "Letztes Viertel",
    emoji: "🌗",
    description: "Loslassen und Reinigung",
    energy: "Aufräumen, reinigen, loslassen",
    ritual: "Räume deinen Raum und dein Herz auf.",
    illumination: 50,
  },
  {
    name: "Abnehmende Sichel",
    emoji: "🌘",
    description: "Rückzug und Vorbereitung",
    energy: "Ruhe, Einkehr, Vorbereitung",
    ritual: "Gönne dir Ruhe und bereite dich auf den neuen Zyklus vor.",
    illumination: 25,
  },
];

const BERLIN = "Europe/Berlin";
const HOUR_MS = 60 * 60 * 1000;
const berlinFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: BERLIN,
  year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

function assertDate(date: Date): void {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) {
    throw new RangeError("Ungültiges Datum für die Mondberechnung.");
  }
}

function berlinParts(date: Date) {
  assertDate(date);
  const parts = berlinFormatter.formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find(p => p.type === type)?.value);
  return { year: value("year"), month: value("month"), day: value("day"),
    hour: value("hour"), minute: value("minute"), second: value("second") };
}

function utcCivil(year: number, month: number, day: number, hour = 0, minute = 0, second = 0): number {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(hour, minute, second, 0);
  return date.getTime();
}

/** Converts an unambiguous Berlin civil midnight/noon to an instant, including DST. */
function berlinCivilDate(year: number, month: number, day: number, hour = 0): Date {
  const wanted = utcCivil(year, month, day, hour);
  let instant = wanted;
  for (let i = 0; i < 3; i++) {
    const p = berlinParts(new Date(instant));
    instant += wanted - utcCivil(p.year, p.month, p.day, p.hour, p.minute, p.second);
  }
  return new Date(instant);
}

function berlinDayKey(date: Date): string {
  const { year, month, day } = berlinParts(date);
  return `${year}-${month}-${day}`;
}

/** Tierkreiszeichen: tropische 30°-Sektoren, nicht die ungleich großen IAU-Sternbilder. */
interface ZodiacSign {
  name: string;
  symbol: string;
  element: string;
  qualitaet: string;
}

const TIERKREIS: ZodiacSign[] = [
  { name: "Widder", symbol: "♈", element: "Feuer", qualitaet: "Energie & Tatendrang" },
  { name: "Stier", symbol: "♉", element: "Erde", qualitaet: "Genuss & Beständigkeit" },
  { name: "Zwillinge", symbol: "♊", element: "Luft", qualitaet: "Kommunikation & Neugier" },
  { name: "Krebs", symbol: "♋", element: "Wasser", qualitaet: "Gefühl & Geborgenheit" },
  { name: "Löwe", symbol: "♌", element: "Feuer", qualitaet: "Selbstausdruck & Freude" },
  { name: "Jungfrau", symbol: "♍", element: "Erde", qualitaet: "Ordnung & Achtsamkeit" },
  { name: "Waage", symbol: "♎", element: "Luft", qualitaet: "Harmonie & Schönheit" },
  { name: "Skorpion", symbol: "♏", element: "Wasser", qualitaet: "Tiefe & Transformation" },
  { name: "Schütze", symbol: "♐", element: "Feuer", qualitaet: "Freiheit & Weisheit" },
  { name: "Steinbock", symbol: "♑", element: "Erde", qualitaet: "Disziplin & Struktur" },
  { name: "Wassermann", symbol: "♒", element: "Luft", qualitaet: "Innovation & Freigeist" },
  { name: "Fische", symbol: "♓", element: "Wasser", qualitaet: "Intuition & Mitgefühl" },
];

/** Wahre geozentrische ekliptikale Länge des Datums, ohne Lookup/Interpolation. */
export function getMoonZodiac(date: Date): ZodiacSign {
  assertDate(date);
  const longitude = EclipticGeoMoon(date).lon;
  return TIERKREIS[Math.floor(((longitude % 360) + 360) % 360 / 30)];
}

export interface ExaktePhase {
  datum: Date;
  name: string;
  emoji: string;
}

function exactPhase(quarter: MoonQuarter): ExaktePhase {
  const phase = MOON_PHASES[quarter.quarter * 2];
  return { datum: new Date(quarter.time.date), name: phase.name, emoji: phase.emoji };
}

// Bounded cache: daily calendar rendering need not recompute a year's ephemerides.
const yearCache = new Map<number, ExaktePhase[]>();
function phasesForYear(year: number): ExaktePhase[] {
  if (!Number.isInteger(year)) throw new RangeError("Das Jahr muss eine ganze Zahl sein.");
  const cached = yearCache.get(year);
  if (cached) return cached;
  const start = berlinCivilDate(year, 1, 1);
  const end = berlinCivilDate(year + 1, 1, 1);
  const phases: ExaktePhase[] = [];
  let quarter = SearchMoonQuarter(new Date(start.getTime() - 1));
  while (quarter.time.date.getTime() < end.getTime()) {
    if (quarter.time.date.getTime() >= start.getTime()) phases.push(exactPhase(quarter));
    quarter = NextMoonQuarter(quarter);
  }
  if (yearCache.size >= 8) yearCache.delete(yearCache.keys().next().value!);
  yearCache.set(year, phases);
  return phases;
}

/** Alle Hauptphasen des Berliner Kalenderjahres; ohne Argument das aktuelle Jahr. */
export function getExakteHauptphasen(year: number = berlinParts(new Date()).year): ExaktePhase[] {
  // Do not expose mutable dates held in the cache.
  return phasesForYear(year).map(p => ({ ...p, datum: new Date(p.datum) }));
}

/** Hauptphase am selben Europe/Berlin-Kalendertag, nicht im ±24-Stunden-Fenster. */
export function getExaktePhaseForDate(date: Date): ExaktePhase | null {
  const { year } = berlinParts(date);
  const key = berlinDayKey(date);
  const phase = phasesForYear(year).find(p => berlinDayKey(p.datum) === key);
  return phase ? { ...phase, datum: new Date(phase.datum) } : null;
}

/**
 * Kalenderphasen nach tatsächlicher Sonne-Mond-Elongation.
 * Die vier Hauptphasen werden nur am Berliner Ereignistag benannt; dazwischen
 * bestimmen die Quadranten die vier zunehmenden/abnehmenden Zwischenphasen.
 * Beleuchtung ist immer die physikalische Beleuchtung am übergebenen Zeitpunkt.
 */
export function getMoonPhaseForDate(date: Date): MoonPhase {
  assertDate(date);
  const event = getExaktePhaseForDate(date);
  const index = event
    ? MOON_PHASES.findIndex(p => p.name === event.name)
    : [1, 3, 5, 7][Math.floor(AstronomyMoonPhase(date) / 90)];
  return { ...MOON_PHASES[index], illumination: getMoonIllumination(date) };
}

/** Geometrisch beleuchteter Anteil in Prozent, auf ganze Prozent gerundet. */
export function getMoonIllumination(date: Date): number {
  assertDate(date);
  return Math.round(Illumination(Body.Moon, date).phase_fraction * 100);
}

export function getCurrentMoonPhase(): MoonPhase {
  return getMoonPhaseForDate(new Date());
}

/** 30 Berliner Kalendertage ab heute (oder optional ab fromDate), jeweils 12 Uhr. */
export function getMoonCalendar(fromDate: Date = new Date()): { date: Date; phase: MoonPhase }[] {
  const { year, month, day } = berlinParts(fromDate);
  return Array.from({ length: 30 }, (_, i) => {
    const normalized = new Date(utcCivil(year, month, day + i));
    const date = berlinCivilDate(normalized.getUTCFullYear(), normalized.getUTCMonth() + 1, normalized.getUTCDate(), 12);
    return { date, phase: getMoonPhaseForDate(date) };
  });
}

/** Strikt zukünftiges Ereignis; niemals ein abgelaufenes Tabellen-Enddatum. */
function nextPhaseDate(date: Date, angle: number): Date {
  assertDate(date);
  let event = SearchMoonPhase(angle, date, 40);
  if (event && event.date.getTime() <= date.getTime()) {
    // Numerical root tolerances can put the event exactly at the search start.
    event = SearchMoonPhase(angle, new Date(date.getTime() + 24 * HOUR_MS), 40);
  }
  if (!event) throw new RangeError("Keine Mondphase im Suchintervall gefunden.");
  return new Date(event.date);
}

export function getNextVollmond(): Date {
  return getNextVollmondFromDate(new Date());
}

export function getNextNeumond(): Date {
  return getNextNeumondFromDate(new Date());
}

export function getNextVollmondFromDate(date: Date): Date {
  return nextPhaseDate(date, 180);
}

export function getNextNeumondFromDate(date: Date): Date {
  return nextPhaseDate(date, 0);
}

/** Die nächsten N Hauptphasen, strikt nach fromDate und über Jahresgrenzen hinaus. */
export function getNextExaktePhasen(fromDate: Date, count: number = 8): ExaktePhase[] {
  assertDate(fromDate);
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new RangeError("Die Anzahl muss eine nichtnegative ganze Zahl sein.");
  }
  if (count === 0) return [];
  const phases: ExaktePhase[] = [];
  let quarter = SearchMoonQuarter(fromDate);
  while (phases.length < count) {
    if (quarter.time.date.getTime() > fromDate.getTime()) phases.push(exactPhase(quarter));
    if (phases.length < count) quarter = NextMoonQuarter(quarter);
  }
  return phases;
}

/** Deutsches Datum mit Berliner MEZ/MESZ, unabhängig von der Gerätezeitzone. */
export function formatMondDatum(date: Date): string {
  assertDate(date);
  return date.toLocaleDateString("de-DE", {
    day: "numeric", month: "long", year: "numeric",
    hour: "2-digit", minute: "2-digit", timeZone: BERLIN,
  });
}

/** Zeitpunktsgenaue Zu-/Abnahme; unabhängig vom Tageslabel einer Hauptphase. */
export function isMoonWaxing(date: Date): boolean {
  assertDate(date);
  return AstronomyMoonPhase(date) < 180;
}

function moonDeclination(date: Date): number {
  return EquatorFromVector(RotateVector(Rotation_EQJ_EQD(date), GeoMoon(date))).dec;
}

/** Auf-/absteigend anhand der tatsächlichen geozentrischen Deklinationsänderung. */
export function getMoonDirection(date: Date): "aufsteigend" | "absteigend" {
  assertDate(date);
  const before = moonDeclination(new Date(date.getTime() - HOUR_MS));
  const after = moonDeclination(new Date(date.getTime() + HOUR_MS));
  return after >= before ? "aufsteigend" : "absteigend";
}

export function getMoonEmoji(date: Date): string {
  return getMoonPhaseForDate(date).emoji;
}
