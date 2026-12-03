# Vorschauabnahme Mondkalender 2027

Stand: 01.12.2026, Abschluss gegen 17:20 UTC. Ausgangspunkt: unveröffentlichter Sicherheitscheckpoint `caeada81`. Dieser Stand wurde ausschließlich für die Sandboxvorschau gebaut und geprüft. Keine Veröffentlichung, kein GitHub-Push, kein Renderdeploy/-neustart, keine Live-DB-Wiederverbindung, Migration, Benutzerinnennachricht oder Kostenressource.

## Erledigt

Die bytegleiche Quelle `data/moon-calendar-2027.json` liefert alle 49 Mondtermine in Europe/Berlin: 25 vollständige Neu-/Vollmondrituale und 24 Viertelimpulse. Titel, Worum, vier Schritte, Dein Satz, Materialien und Impulse bleiben wörtlich. Die neun vorhandenen Jahreskreis-Originale werden den gelieferten 2027-Daten zugeordnet; ältere Jahreszahlen werden nur in ihrer Darstellung ausgeblendet. Neue Texte einschließlich „Mein Jahr 2028“ bleiben unverändert. Alle 58 Details sind erreichbar, jeweils mit dem Originalhinweis.

Heute kündigt das nächste echte Ritual ab dem dritten Berliner Kalendertag vorher bis einschließlich Ereignistag an. Viertelimpulse zählen nicht als Ritualankündigung. Die aktuelle Gerätezeit wird erst nach der identischen statischen Erstansicht übernommen und beim Aktivwerden sowie minütlich aktualisiert. So verursacht ein späterer Tag/Jahreswechsel keine React-Hydrierungsfehler aus einem älteren Webexport. Auch der tagesaktuelle Mondbildschirm hat einen sicheren Erstladerahmen.

Fünf Sets und zehn Zusatzprodukte werden zentral aus der gelieferten JSON-Datei aufgelöst. Die fünf JPGs sind unveränderte Originalbytes. Unter den Vollritualen stehen Bild, exakter Name/Inhalt, „Zum Set“ und das gelieferte Zusatzprodukt unter „Dazu passt“. Alle neun Jahreskreisfeste haben bereits belegte Setzuordnungen. Für Jahreskreisfeste und Viertelimpulse wurden keine nicht gelieferten Zusatzprodukte erfunden. Viertelimpulse erhalten keine erfundene Setzuordnung. Keine Preise oder Verknappungstexte.

Mit Lara zeigt das Webinar als erste Inhaltskachel und die fünf Sets direkt unter Shop. Der vorläufige Shop ist `https://dieseelenplanerin.de/shop`. Die Webinarkachel steht außerdem ausschließlich im fertigen Seelenplan direkt unter „Mit Lara besprechen“, mit dem gelieferten Wortlaut und `https://www.seelenplanerin.de/inbound-termine`. Alle Aktionen laufen durch die vorhandene sichere externe Linköffnung.

Der bereits vorbereitete enge Filter für die vier fest eingebauten Inner-Circle-Beispiele bleibt erhalten. Keine echten Beiträge, Konten oder Einträge wurden gelöscht oder verändert. Admin-Originaloberfläche und ursprüngliche Ritualdaten bleiben bytegleich.

## Erfolgreiche Prüfungen

740 gezielte isolierte Tests: Kalender/Commerce/Integration 192, Redesign 124, exportbezogenes Routing 170, tRPC 51, REST/Journal/Admin 110, Medien 59 und Datenbankfehler 34. Kein Lauf der historischen Gesamtsuite mit echten Versand-/Netztests. TypeScript, Serverbuild, `git diff --check` und frischer Expo-Webexport erfolgreich. Vorige Exporte außerhalb des Repositorys archiviert, nicht gelöscht.

Vier abschließende Browserläufe vollständig erfolgreich, jeweils ohne Seitenfehler:

- Neuer Kalender: beide Layoutbreiten, alle 49 gerenderten Kalendereinträge, alle 49 Originaldetails und neun Jahreskreisdetails, tatsächliche Set-/Zusatzprodukt-Öffnungsziele, vorläufiger Shop, Webinar in Mit Lara und im Ergebnis, Berliner Mitternachtsgrenzen und künftige Mondansichten.
- Bestehender Umbau: vier Tabs und alle drei Seelenplanergebnisse bei 375 × 812 und 1280 × 900, lokale Persistenz, Tageshaken, Karten und externe Angebotsaktionen.
- Bisherige Nachbesserungen: Originalaudio Play/Pause und Zeitfortschritt im mobilen Chromium, Bildhöhen, Titel, beide Meditationen im Tageswechsel und direkte Routenweiterleitungen.
- Verwaltung: anonyme sowie lokal gefälschte Adminflags gewähren keinen Dashboardzugriff und lösen keine geschützten Verwaltungsabfragen aus.

Der erste neue Kalender-Browserlauf hatte ausschließlich bei den simulierten künftigen Tagen Hydrierungsfehler aufgezeigt. Nach der gezielten Erstladekorrektur wurde erneut exportiert und die komplette Browserkette erfolgreich wiederholt. Frühere fehlgeschlagene Läufe werden nicht als Abnahme gezählt. Kein physisches iPhone-/Androidgerät und kein echter Kontenlogin wurde hier abgenommen.

## Zusätzlicher Sicherheitsnachweis und offene Live-Punkte

Die Passwortmigration wurde mit dem bereits verschlüsselten Kandidatenbackup ausschließlich im Arbeitsspeicher simuliert: 9/9 Community- und 15/15 Journalpasswörter funktionieren danach unverändert; alle anderen Felder blieben unverändert. Kein Netzwerk, keine Datenbankänderung und keine echte Migration. Der anonymisierte Nachweis liegt in `docs/security-review-20261201/offline-password-proof.json`.

Die Reparatur ist damit ausdrücklich **nicht vollständig live abgeschlossen**. Die aktive Render-DB-Zuordnung und echte Treiberursache sind nicht bestätigt; das private Kandidatenbackup ist kein bestätigtes Livebackup und kein dauerhaftes unabhängiges Offsitebackup. Vor einem Hash-only-Release muss die wirkliche Bestandsmigration am bestätigten Ziel passworterhaltend erfolgen. Auth-/Journaladmin-/OAuthkonfiguration und dauerhaft privater Audiospeicher müssen bestätigt werden; alte öffentliche CDN-Ursprungsadressen werden durch den lokalen Schutz nicht widerrufen. Echte Geräte-, Mitglieder-/Journal- und Audio-Langlaufprüfung bleiben offen. Details und Expositionsbeleggrenzen stehen unverändert in `docs/security-review-20261201/integration-and-release.md`.

Native Konfiguration, Abhängigkeiten und Runtime 1.0.20 sind unverändert. Deshalb ist ein passender iOS-/Android-OTA-Stand grundsätzlich möglich; aktuell kein technisch erforderlicher Storebuild festgestellt. Echtes Geräte-/Runtime-Matching bleibt Voraussetzung. Kein OTA wurde veröffentlicht.

Eine spätere Freigabe muss den gemeinsam abschließend geprüften Sicherheits-/DB-/Web-/Appstand umfassen, einschließlich aller weiter betriebenen Produktionsbackends, Web und iOS-/Android-OTA. Solange die genannten Live-Punkte offen sind, wird dieser Vorschaucheckpoint nicht als freigabefertige vollständige Sicherheitsreparatur bezeichnet.
