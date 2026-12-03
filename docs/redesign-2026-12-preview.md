# Die Seelenplanerin – unveröffentlichte Vorschau

Stand: 1. Dezember 2026. Es wurde nichts veröffentlicht: kein GitHub-Push, kein Render-Deployment, kein App-Update und keine OTA-Veröffentlichung. Es wurden keine Konten, Inhalte oder Wartelisteneinträge gelöscht, keine Datenbankmigrationen ausgeführt und keine E-Mails oder Push-Nachrichten versandt. Die Admin-Oberfläche ist gegenüber dem Ausgangsstand unverändert; ein Prüfsummentest bestätigt das.

**Vorschau:** https://8081-ia4qzma8m5vxkwvxkb6r2-64b733ed.us5.manus.computer

## Was sich geändert hat

Die App hat die vier gewünschten Bereiche **Heute, Seelenplan, Mit Lara und Ich**. Farben, Schriften und die bereitgestellten Bilder sind übernommen. Die Handyansicht orientiert sich an der gelieferten Vier-Seiten-Vorlage. Am Computer stehen Bild und Text nebeneinander, damit Laras Gesicht nicht angeschnitten wird.

Der Seelenplantest übernimmt Fragen, Antwortmöglichkeiten, Ergebnistexte und Angebotszuordnung aus der HTML-Vorlage. Antworten und Plan bleiben auf dem jeweiligen Gerät, ohne Anmeldung. Der gespeicherte Plan enthält den persönlichen Satz und sieben Kalendertage zum Abhaken. Künftige Tage sind gesperrt, verpasste bleiben offen. Beim vollständigen Wiederholen wird der bisherige Plan lokal im Verlauf erhalten.

Die Tageskarte verwendet die 36 gelieferten Originalkarten und Originaltexte. Sie wird von der Nutzerin selbst aufgedeckt und bleibt bis zum nächsten lokalen Kalendertag stabil. Auch nach einem Neuladen bleibt die aufgedeckte Karte erhalten.

Die Mondberechnung arbeitet astronomisch über 2026 hinaus und zeigt Ereigniszeiten für Europe/Berlin. Die vier vorgegebenen Kontrolltermine stimmen. Vorhandene Rituale werden nach Datum beziehungsweise Mondphase ausgewählt, ohne alte Jahrestermine als neue Ereignisse auszugeben oder Ritualtexte umzuschreiben.

Die drei Hauptangebote haben interne Kurzseiten mit den Originaltexten. Die drei Handlungsoptionen stehen in der gewünschten Reihenfolge: Termin, vorausgefüllte WhatsApp-Anfrage und Angebotswebseite. Es gibt dafür kein neues Kontaktformular und keine Kontaktdatenspeicherung. Die alte Zeitslotbuchung führt jetzt zum freigegebenen Terminlink, der alte Akademie-Einstieg zur neuen Kurzseite. Alte Bereiche sind aus der Navigation ausgeblendet; ihre Quellen und Inhalte bleiben erhalten.

Der Inner Circle prüft jetzt eine echte serverseitige Anmeldung. Eine bloße lokale Freischaltung oder ein gefälschter gespeicherter Nutzer reicht nicht. Die Meditationsdaten werden ebenfalls serverseitig geprüft; öffentliche Antworten enthalten keine Premium-Meditationen. Die verbleibende Grenze beim direkten Audio-Dateizugriff ist unten ausdrücklich genannt.

Die Benachrichtigungsfrage erscheint nicht beim Appstart oder Mitgliederlogin. Die Aktivierung liegt unter Ich → Erinnerungen. In dieser unveröffentlichten Vorschau wird dabei kein Gerät registriert. Der beanstandete Rosenquarz-Heilsatz wurde durch den vorgegebenen Satz ersetzt.

## Was geprüft wurde

- **89 gezielte automatisierte Tests bestanden:** 19 für Plan, Karten und Links; 44 für Mond und Rituale; 20 für Anmeldung und Berechtigungen; 6 für Navigation, unveränderte Verwaltung und Vorschau-Dateiauslieferung.
- TypeScript-Prüfung, Serverbuild und Webexport erfolgreich.
- Alle vier Hauptbereiche im Browser mit **375 × 812** und **1280 × 900** geprüft und visuell kontrolliert; keine horizontalen Überläufe.
- Alle drei Ergebnisse in beiden Größen vollständig durchgeklickt: Seelenklang, Seelenakademie und CEO-Table. Speicherung nach Neuladen, Tag-1-Haken, gesperrter Tag 2 und Wiederholung mit Erhalt des vorherigen Plans geprüft.
- Während der Testabläufe keine Übermittlung der Testantworten an eine API; keine schreibenden API-Anfragen des Tests.
- Karte vor dem Aufdecken verdeckt, danach samt Text sichtbar und nach Neuladen unverändert. Mitternachtswechsel zusätzlich automatisiert geprüft.
- Angebotsbuttons im Browser abgefangen: exakte Ziele, WhatsApp-Texte, Reihenfolge und Öffnung im neuen Tab mit `noopener,noreferrer` bestätigt. Es wurde nichts gebucht und keine WhatsApp-Nachricht versandt.
- Die sechs Angebots-/Sessionseiten, Shop, Calendly, Rauhnächte und Datenschutz lieferten beim lesenden Linktest HTTP 200. WhatsApp leitete korrekt zur eigenen Versandvorschau weiter; Instagram zur Instagram-Anmeldung.
- Direkter Premium-Datenabruf ohne Token und mit gefälschtem Token: jeweils HTTP 401. Die Premiumseite bleibt auch bei gefälschtem lokalem Login gesperrt. Vorschau-Migrationsroute: HTTP 403.
- Der abschließende vollständige Browserlauf meldete **keine JavaScript-Seitenfehler**.

## Was noch offen ist

**Öffentliche Meditation:** Die vorhandene API liefert aktuell keine aktive, öffentlich freigegebene Meditation mit gültiger Audiodatei. Deshalb gibt es auf Heute und im Plan keine leere Meditationskachel. Es wurde kein vorhandener Premiuminhalt öffentlich gemacht und nichts ergänzt oder gelöscht. Die tatsächliche Wiedergabe mit einem bestehenden Mitgliederkonto ist noch nicht auf einem echten Gerät abgenommen.

**Seelenjournal in der Vorschau:** Die bestehenden Inhalte und Zugangsdaten bleiben erhalten. Sein bisheriger Login und seine persönlichen Datenrouten sind in der bewusst schreibgeschützten Vorschau gesperrt. Es wurde kein echtes Kundinnenkonto für einen Loginversuch verwendet. Deshalb sind dieser Login und die authentifizierten Journal-Unterseiten noch nicht Ende-zu-Ende abgenommen.

**Vollmondritual:** Im Bestand fehlt ein allgemeines, zeitloses Vollmondritual ohne Monats-, Jahres- oder Ereignisbezug. Wo kein passendes Originaldatum existiert, wird das vorhandene allgemeine Erdungsritual verwendet, statt einen neuen Text zu erfinden. Für ein ausdrücklich allgemeines Vollmondritual fehlt weiterhin der freigegebene Text.

**Audio-Dateischutz vor einer Livefreigabe:** Die App und ihre Premium-API verlangen jetzt Anmeldung. Bereits bekannte direkte Ursprungsadressen der Audiodateien bleiben aber beim bisherigen öffentlichen Dateispeicher erreichbar. Vollständiger Schutz dieser Dateien erfordert privaten Speicher oder kurzlebige signierte Medienlinks sowie gegebenenfalls das Ersetzen alter öffentlicher Adressen. Das ist noch nicht eingerichtet. Ein vollständiger Premium-Dateischutz wird deshalb ausdrücklich nicht behauptet.

**Betrieb und echte Geräte:** iPhone und Android wurden nicht auf physischen Geräten getestet; geprüft wurden die Handy- und Desktopansichten im Browser. Tatsächlicher Pushversand wurde absichtlich nicht getestet. Die neue Community-Sitzung benötigt einen ausreichend langen Server-Signaturschlüssel; Logout-Sperren und Loginlimits sind bislang pro Serverprozess gespeichert. Vor einer späteren Veröffentlichung sind außerdem die älteren Verwaltungs-/Wartungsrouten außerhalb des neuen tRPC-Schutzes gesondert zu prüfen und abzusichern. In dieser Vorschau sind diese Routen vollständig blockiert.

**Live geht die App erst nach Laras ausdrücklichem OK.**

## Technische Fortsetzung

Ausgangsstand a9e8cbe8. Vollständiges Quellarchiv vor Umbau: `/home/ubuntu/seelenplanerin-redesign-backup/app-vor-umbau-a9e8cbe8.zip`. Ersetzte Quellseiten außerdem unter `legacy/redesign-2026-12/`; in tsconfig ausgenommen. Vorheriger generierter Webbestand unter `/home/ubuntu/seelenplanerin-redesign-backup/web-dist-before-final-20261201` erhalten. `web-dist` enthält nur den frischen finalen Export, keine alten Bundles. Temporäre Exporte künftig immer nach `web-dist-next`, erst nach Erfolg ersetzen. Metro benötigt bei diesem Projekt `--clear`, sonst kann NativeWind einen SHA-1-Cachefehler für web.css erzeugen.

Automatisiert: `pnpm exec vitest run --config vitest.redesign.config.ts`, `pnpm check`, `pnpm build`. Die gesamte historische Suite nicht unkontrolliert starten, da alte Tests echte Netzwerk-/Versandaktionen enthalten können. Browserabnahme: `python scripts/redesign-preview-e2e.py`; Ziele und Ergebnis in `docs/preview-checks/browser-acceptance.json`, externe Lesetests in `external-links.json`, Screenshots im selben Ordner. Original-Testreferenzen liegen dauerhaft unter tests/fixtures.

Die verwaltete Vorschau startet `pnpm dev` und wird bei Dateiänderungen automatisch neu gestartet. Danach HTTP 200 auf 8081 und /api/health auf 3000 abwarten. `SEELENPLAN_PREVIEW=1`/NODE_ENV development sperren alle API-Schreib-/Versand-/Wartungswege bis auf reinlesende Community-Anmeldung/Logout; Startmigrationen und Cron sind aus. CORS erlaubt die beiden getrennten Community-/Admin-Tokenheader. Premium-Medien ohne Token und mit gefälschtem Token HTTP 401, /api/run-migrations HTTP 403 geprüft.

Die vorhandenen Legacy-Keys community_users und community_current_user werden nicht gelöscht, aber niemals zur Berechtigung verwendet. Keine Migration oder automatische Entfernung dieser lokalen Altbestände einführen. Kein Publish, GitHub-Push, Renderdeploy oder OTA ohne ausdrückliche neue Freigabe.

## Nachtrag: sieben Vorschaukorrekturen vom 1. Dezember 2026

Dieser Nachtrag ersetzt die frühere Einschränkung **Öffentliche Meditation** oben. Die gelieferten Originaldateien Mut-zur-Veraenderung.m4a (8:16) und Selbstliebe.m4a (9:27) sind jetzt kostenlos ohne Anmeldung verfügbar: täglich wechselnd auf Heute, beide einzeln im Plan und unter Ich/Meine Meditationen. Originalbild meditation.jpg. Dateien bytegleich mit den Uploads und jeweils genau einmal im Export; keine Transkodierung, Lautstärke-, Tempo- oder Tonänderung. Keine DB-Einträge angelegt, gelöscht oder verändert. View-only-Deduplizierung erkennt normalisierte Titel, IDs, Dateien, SHA und URL; Premium-/inaktive Reihen werden vor dem Merge ausgeschlossen. Die beiden lokalen Originale bleiben auch bei ergänzendem API-Ausfall verfügbar.

Mobiler Webplayer mit echtem HTMLAudioElement und synchronem Tap-Kontext; native Variante mit Expo Audio SDK 54. Pause beim Verlassen. Vorschau liefert M4A als audio/mp4 mit HEAD und Byte-Ranges. Chromium-Touch-Nachtest beider Dateien erfolgreich: Start, fortschreitende Wiedergabe und nach Pause stabile Position, ohne Anmeldung. Das ist eine mobile Browserprüfung, kein Test auf einem physischen iPhone/Androidgerät.

Heute-Kopfbild höher, Text und Button außerhalb von Gesicht und Händen. Teststart bildfüllend mit start-heute.jpg über die Höhe wie in der HTML-Vorlage. Angebotsnamen und Sieben-Tage-Überschrift jeweils einmal; Satz und Satzlabel zentriert. Alle zwölf Tierkreiszeichen korrekt dekliniert, Ritualbutton heißt Alle Rituale. Anonyme Premiumseite zeigt nur den gewünschten Mitgliederhinweis und Anmelden im neuen Design; Serverprüfung bleibt aktiv.

Alle ausgeblendeten Altbereiche und Kindpfade werden vor Mount und beim statischen Export abgefangen. Echte 302-Weiterleitung nach Heute bei direkten Vorschauaufrufen; unbekannte Seiten ebenfalls Heute. Quellen bleiben erhalten. Auch altes Push-Onboarding und Design-Testseiten gesperrt. Benötigte Anmeldungen, Verwaltung, OAuth, Journal, Mond und Rituale bleiben erreichbar. NotFound-/Sitemap-Fallbacks verhindern Unmatched Route und automatisch aufgelistete Altlinks. Gemeinsame Policy: shared/route-policy.json. Fehlende Assets erhalten 404 statt HTML.

Nachweise: docs/preview-checks/refinements/acceptance.json, audio-originals.json und 375-/1280-Screenshots; bisherige vollständige Browserabnahme ebenfalls erneut erfolgreich. Isolierte Tests über vitest.redesign.config.ts sowie vitest.routing.config.ts, echte Exportprüfung per ROUTING_EXPORT_DIR. Andere frühere Releasegrenzen (privater Premium-Dateispeicher, Seelenjournal-/Mitglieder-E2E, Alt-REST-Audit, physische Geräte) bleiben offen und werden durch diese Änderungen nicht als erledigt behauptet.

Weiterhin ausschließlich Vorschau: keine Veröffentlichung, keine E-Mail-/Push-Sendung, DB-Migration, GitHub-Aktion, Render-Veröffentlichung oder OTA. Keine Konten, Einträge oder Inhalte gelöscht. Vorige Webbuilds vollständig außerhalb des Projekts archiviert. Admin-Quelldatei bytegleich erhalten.
