import { RITUALE_2026, type Ritual } from "../data/rituale-kalender";
import { getExaktePhaseForDate, isMoonWaxing } from "./moon-phase";

type RitualMoonPhase = "Neumond" | "Vollmond" | "zunehmend" | "abnehmend";

/**
 * Redaktionell geprüfte, zeitunabhängige Bestandsrituale.
 * Es gibt im Kalender kein zeitunabhängiges Vollmond-Ritual: Alle enthalten
 * Monats-, Jahres-, Tierkreis- oder Ereignisbezüge. Dafür wird die vorhandene
 * allgemeine Erdungsmeditation verwendet, nicht ein alter Vollmond behauptet.
 * Die Originaltexte und auch deren archiviertes `datum` bleiben unverändert.
 */
const GENERIC_RITUAL_IDS: Record<RitualMoonPhase, string> = {
  Neumond: "apr-2",       // Neumond-Intentions-Ritual
  zunehmend: "mar-4",    // Morgenritual für Klarheit und Intention
  Vollmond: "mai-5",     // Allgemeines Erdungs-Ritual im Wald
  abnehmend: "mai-5",    // Erdung und innere Ruhe
};

function isEclipseRitual(ritual: Ritual): boolean {
  return /finsternis|blutmond|eclipse/i.test([
    ritual.titel, ritual.kurz, ritual.affirmation,
    ...ritual.abschnitte.map(section => section.text),
  ].join(" "));
}

/**
 * Liefert ausschließlich ein vorhandenes Ritualobjekt oder null, ohne Kopie,
 * Textänderung, Datumskorrektur oder neue Ritualtexte. Keine I/O/Backend-Aufrufe.
 *
 * Neumond/Vollmond richten sich nach dem Berliner Ereignistag. Dazwischen
 * entscheidet die tatsächliche astronomische Zu-/Abnahme (auch an Vierteln).
 * Ein datiertes Mondritual ist nur am vollständigen Originaldatum auswählbar,
 * niemals durch Monat/Tag-Recycling in 2027+. Finsternistexte werden grundsätzlich
 * ausgeschlossen: Diese Funktion prüft keine gegenwärtige Finsternis.
 */
export function getRitualForMoon(date: Date): Ritual | null {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) return null;

  const event = getExaktePhaseForDate(date);
  const phase: RitualMoonPhase = event?.name === "Neumond" || event?.name === "Vollmond"
    ? event.name
    : isMoonWaxing(date) ? "zunehmend" : "abnehmend";

  if (phase === "Neumond" || phase === "Vollmond") {
    const originalDate = date.toLocaleDateString("de-DE", {
      timeZone: "Europe/Berlin", day: "numeric", month: "numeric", year: "numeric",
    });
    const dated = RITUALE_2026.find(ritual =>
      ritual.datum === originalDate && ritual.kategorie === phase && !isEclipseRitual(ritual),
    );
    if (dated) return dated;
  }

  return RITUALE_2026.find(ritual =>
    ritual.id === GENERIC_RITUAL_IDS[phase] && !isEclipseRitual(ritual),
  ) ?? null;
}
