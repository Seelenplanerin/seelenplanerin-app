import source from "../data/moon-calendar-2027.json";

export type MoonPhase = "vollmond" | "neumond";
export interface MoonEvent {
  date: string; // YYYY-MM-DD (Europe/Berlin), already assigned by the source
  zodiac: string;
  title: string;
  body: string;
}
export type MoonRitualEvent = MoonEvent & { phase: MoonPhase };

/** Use the original Berlin calendar date, never reinterpret it as a UTC instant. */
export function getMoonRitual2027(date: string): MoonRitualEvent | undefined {
  const entry = source.mond.find(event => event.datum === date);
  if (!entry || (entry.phase !== "Vollmond" && entry.phase !== "Neumond")) return undefined;
  return {
    date: entry.datum,
    zodiac: entry.zeichen.replace(/^(im|in der|in den) /, ""),
    // Keep the phase in the title for the existing duplicate check.
    title: `${entry.phase} ${entry.zeichen} – ${entry.titel}`,
    body: [entry.titel, entry.worum, entry.schritte!.map((step, i) => `${i + 1}. ${step}`).join("\n"), entry.dein_satz].join("\n\n"),
    phase: entry.phase === "Vollmond" ? "vollmond" : "neumond",
  };
}

export function berlinMoonDateKey(now: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(value => value.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/** Notification only; the full, unmodified ritual content remains in the DB message. */
export function moonPushHint(phase: MoonPhase): string {
  return phase === "vollmond"
    ? "Heute ist Vollmond 🌕 Lege deine Steine heute Nacht ins Mondlicht. Dein Ritual findest du unter Mond in der neuen App."
    : "Heute ist Neumond 🌑 Dein Ritual findest du unter Mond in der neuen App.";
}
