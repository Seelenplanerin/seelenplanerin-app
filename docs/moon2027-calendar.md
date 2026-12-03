# Mond- und Ritualkalender 2027

Stand: 1. Dezember 2026. Ausschließlich lokaler, unveröffentlichter Arbeitsstand ab Checkpoint `caeada81`. Kein Commit, Push, Publish, Login, Versand, Datenbankzugriff oder eigener Netzwerkaufruf für diese Umsetzung.

## Datenintegrität

`data/moon-calendar-2027.json` wurde nicht verändert. Die Datei ist bytegleich mit `/home/ubuntu/moon-2027-input/Mondkalender 2027.json`.

SHA-256: `0182818da191c51c5e6fafa868043dad4246434ef073a9904bb3f67e55a38870`.

Das Modell übernimmt alle **49 Mondtermine**: **25 Neu-/Vollmondrituale** und **24 Viertelimpulse**. Datum, Uhrzeit und Zeichen werden aus der Datei übernommen, nicht durch astronomisch errechnete abweichende Angaben ersetzt. Titel, Worum-Text, sämtliche vier Schritte, Dein-Satz, Materiallisten, Produktnamen und Viertelimpulse bleiben wörtlich. Insbesondere bleiben „Mein Jahr 2028“ und die Jahreszahlen in den gelieferten neuen Ritualtexten erhalten.

Alle **neun Jahreskreisfeste** besitzen ein vorhandenes Originalritual. Die 2027-Daten stammen ausschließlich aus der neuen Datei; die Ritualtexte stammen ausschließlich aus `data/rituale-kalender.ts`.

| Name | Datum 2027 | Original-ID |
| --- | --- | --- |
| Imbolc | 2027-02-01 | feb-1 |
| Ostara | 2027-03-20 | mar-3 |
| Walpurgisnacht | 2027-04-30 | apr-3 |
| Beltane | 2027-05-01 | mai-1 |
| Litha | 2027-06-21 | jun-2 |
| Lughnasadh | 2027-08-01 | aug-1 |
| Mabon | 2027-09-23 | sep-1 |
| Samhain | 2027-10-31 | okt-2 |
| Yule | 2027-12-22 | dez-1 |

Die Bestandsquelle ist unverändert gegenüber `caeada81`; SHA-256: `b321e7ebf0d9ba7bb9c06031e494122d60a9521cb5fe7f1dcbf01a0d369becd5`. Das Modell referenziert die tatsächlichen Originalobjekte. Ältere Jahreszahlen werden nur bei der Textdarstellung der Bestandsrituale ausgeblendet; die zugrunde liegenden Daten und archivierten Originaldaten bleiben erhalten. Sollte später eine zugeordnete Original-ID fehlen, wird das fehlende Original ausdrücklich angezeigt und nicht mit erfundenem Ritualtext ersetzt.

## Modell und Integrationsvertrag

Neue Datei: `lib/moon-calendar-2027.ts`.

```ts
interface CalendarRitual2027 {
  readonly id: string;
  readonly datum: `${number}-${number}-${number}`;
  readonly titel: string;
  readonly phase?: string;
  readonly worum?: string;
}

getUpcomingRitual2027(now: Date): CalendarRitual2027 | null
getMoonEvent2027ForDate(now: Date): MoonEvent2027 | null
```

`getUpcomingRitual2027` liefert ausschließlich echte Mondrituale oder Jahreskreisfeste mit vorhandenem Original. Viertelimpulse sind ausgeschlossen. Das Ankündigungsfenster beginnt um 00:00 Uhr Europe/Berlin drei **Kalendertage** vor dem Ereignis und endet mit dem Berliner Ereignistag. Ein früherer Ereignistag wird niemals zurückgegeben. Innerhalb des Ereignistags bleibt ein Ritual auch nach der angegebenen Phasenuhrzeit sichtbar, entsprechend dem vereinbarten inklusiven Kalendertag-Vertrag. Bei überlappenden Fenstern gewinnt das chronologisch nächste Ereignis. Ungültige Date-Eingaben liefern bei beiden Integrationsfunktionen `null`.

`getMoonEvent2027ForDate` liefert das vollständige Originaltermin-Modell am Berliner Datum des übergebenen Zeitpunkts oder `null`. Damit kann die Heute-Ansicht Dateiphase und Dateizeichen priorisieren.

Weitere Exporte: `MOON_EVENTS_2027`, `MOON_RITUALS_2027`, `YEAR_CIRCLE_2027`, `CALENDAR_ENTRIES_2027`, `MOON_CALENDAR_2027`, `CALENDAR_NOTICE_2027`, `CALENDAR_TIME_ZONE`, `CALENDAR_YEAR`, `getCalendarEntry2027`, `getMoonEvent2027`, `calendarEntryTitle`, `displayOriginalRitualText`, `berlinDateKey`, `berlinDateTime`, `addCalendarDays`, `formatCalendarDate` sowie die Typen `MoonEvent2027`, `MoonRitual2027`, `QuarterImpulse2027`, `YearCircle2027`, `CalendarEntry2027`.

Die diskriminierten `kind`-Werte sind `mondritual`, `impuls`, `jahreskreis`. Nur `mondritual` besitzt die gelieferten vier Schritte und Produktzuordnungen. `jahreskreis.original` referenziert das unveränderte Bestandsritual; `legacyRitualId` dient der belegten Commercezuordnung.

Datumshilfen sind unabhängig von der Gerätezeitzone. Kalendertage werden über UTC-Zivilkomponenten addiert, nicht über 24-Stunden-Zeitintervalle. `berlinDateTime` ermittelt den tatsächlichen Berliner Offset; nicht existierende Ortszeiten während der Frühlingsumstellung werden abgewiesen, doppelte Ortszeiten im Herbst wählen das frühere Vorkommen. Die gelieferten Ereignisse lassen sich sämtlich eindeutig zurückkonvertieren.

## Oberfläche und neue Route

- `app/(tabs)/mond.tsx`: Dateiereignisse 2027 haben Vorrang bei Phase, Zeichen, Zeit und Ritual/Impuls. Ein Monatsfilter und **„Alle 49“** erschließen den gesamten Mondkalender. Jeder Termin führt zur Detailroute. Astronomie bleibt für andere Jahre, aktuelle Beleuchtung und Bewegungsrichtung nutzbar. Das Astronomiemodul selbst wurde nicht verändert.
- `app/(tabs)/rituale.tsx`: alle **58** Einträge sind standardmäßig sichtbar, damit auch frühere Termine erreichbar bleiben. Suche, Monatsgliederung und die Filter Alle/Neumond/Vollmond/Viertelimpulse/Jahreskreis sowie der optionale Schalter „Nur Termine ab heute“ sind vorhanden.
- `app/ritual-2027/[id].tsx`: neue gemeinsame Detailroute, 58 statische Parameter. Mondrituale zeigen Originaltitel, Worum, Materiallisten, vier Schritte und Dein-Satz. Viertel zeigen ausdrücklich den Originalimpuls ohne erfundenes Ritual und ohne Produktwidget. Jahreskreisfeste zeigen die vorhandenen vollständigen Originalabschnitte samt Materialien und Affirmation. Der Hinweis aus der Dateiwurzel steht unter jedem Ritual bzw. Impuls.
- `app/ritual-original/[id].tsx`: ausschließlich Darstellung angepasst; ältere Jahreszahlen aus sichtbaren Bestandsritualtexten entfernen, Wurzelhinweis ergänzen, vorhandene Palette nutzen. Keine Änderung an Bestandsdaten oder statischen Original-IDs.

**Einziger neu benötigter Routeprefix:** `/ritual-2027/` beziehungsweise Allowlist-Muster `/ritual-2027/[id]`.

ID-Beispiele: `mond-2027-01-07`, `jahreskreis-2027-02-01`. Ein Jahreskreisfest und ein Mondtermin am selben Tag bleiben durch die unterschiedlichen Präfixe eindeutig.

Bestehende Cormorant-/Jost-Designbausteine und die sechs Farben aus `components/seelen-design` werden verwendet. Keine neuen Bilder, Preise, Ritualtexte oder Produktzuordnungen wurden erfunden.

Die neue Detailroute bindet `RitualRecommendations` aus `components/ritual-commerce.tsx` ein: bei Mondritualen mit `setName={entry.passendes_set.name}` und `accessoryName={entry.dazu_passt.name}`, bei Jahreskreisfesten mit belegter `legacyRitualId`. Es wurden keine Produkt-URLs in der Detailroute dupliziert.

## Lokale Prüfungen

Konfiguration: `vitest.moon2027.config.ts`, Node-Umgebung, Alias `@`, ausschließlich `tests/moon2027-*.test.ts`, kein dotenv, keine DB-Umgebungswerte, keine Setupimporte historischer Tests.

Eigene Tests: `tests/moon2027-calendar.test.ts` mit **143 erfolgreichen Tests**. Abgedeckt sind Dateibytes, 49/9/58-Vollständigkeit und eindeutige IDs, alle Originaltexte und vier Schritte, jeder gelieferte Zeitpunkt, Phasen-/Zeichenpriorität, neun belegte Originalzuordnungen, unveränderte Bestandsquelle, Erhalt von 2028, Berliner Mitternacht statt UTC-Datum, Sommer-/Winteroffsets, DST-Lücke und -Doppelstunde, 23-/25-Stunden-Tage, Jahreswechsel und Schaltjahr, genaue Fensterränder, keine Viertel in der Vorschau sowie eine vollständige Prüfung der Vorschau für jeden Tag von Ende 2026 bis Anfang 2028 jeweils um 00:00, 12:00 und 23:59 Uhr.

Ausgeführt:

```sh
pnpm exec vitest run --config vitest.moon2027.config.ts
TZ=America/Los_Angeles pnpm exec vitest run --config vitest.moon2027.config.ts
TZ=Pacific/Kiritimati pnpm exec vitest run --config vitest.moon2027.config.ts
pnpm exec tsc --noEmit --pretty false
```

Alle drei Testläufe: **191/191 grün** in drei Dateien, einschließlich der parallel hinzugekommenen Commerce- und Parentintegrationstests. TypeScript: erfolgreich ohne Diagnosen. `git diff --check` für die geänderten Bestandsansichten: erfolgreich.

## Übergabe / verbleibende Aufgaben

Keine fehlenden Jahreskreis-Originale festgestellt. Kein vollständiger Browserlauf und kein Expoexport durch diesen Teilauftrag, wie vereinbart. Visuelle Endkontrolle, vollständiger Export, Heute-Einbindung und Routen-Allowlist liegen beim Parent. Die gemeinsame Quelle und alle Dateien anderer Bearbeitender wurden von diesem Teilauftrag nicht geändert. Der Arbeitsstand bleibt unveröffentlicht.
