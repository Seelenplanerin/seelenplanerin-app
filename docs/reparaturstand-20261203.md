# Seelenplanerin: Reparaturstand vom 3. Dezember 2026

**Die Reparaturen sind als unveröffentlichte Vorschau vorbereitet und getestet. Die Live-App ist dadurch noch nicht repariert. Bitte jetzt keinen alten Stand auf Render neu verbinden und nichts manuell deployen.**

Vorschau: https://8081-ia4qzma8m5vxkwvxkb6r2-64b733ed.us5.manus.computer

## Der Datenbankfehler ist gefunden

Das in Render gespeicherte Datenbankpasswort wird von der Datenbank abgewiesen: Fehler 1045, „Access denied“. Ziel und Benutzer stimmen mit dem vorhandenen funktionierenden Lesezugang überein; nur das Passwort unterscheidet sich. Mit diesem funktionierenden Zugang lässt sich derselbe Bestand verschlüsselt und mit Zertifikatsprüfung lesen. Die Live-App wurde ausdrücklich nicht wieder angebunden, weil der dort noch laufende alte Code die Mitgliederliste unzureichend schützt.

Der neue Render-Schlüssel funktioniert. Du musst ihn nicht nochmals eingeben. Keine Zugangsdaten wurden im Chat ausgegeben oder in den Appcode geschrieben.

## Sicherung und vorhandene Konten

Eine neue vollständige verschlüsselte Sicherung aller **20 Tabellen des bestätigten aktiven Datenbankziels** ist erstellt. Die tatsächlich gespeicherte Datei wurde unabhängig entschlüsselt, auf Integrität geprüft und mit allen Zeilenzahlen abgeglichen. Der Schlüssel liegt getrennt. Die alte Sicherung bleibt erhalten.

Der Bestand enthält **9 Communitykonten, 15 Journalkonten und 9 Seelenakademie-Wartelisteneinträge**. Das ist nicht gleichbedeutend mit 33 verschiedenen echten Kundinnen. Bekannte Tests und Betreiberkonten sind darunter; die übrigen Konten sind nicht unabhängig als echte Personen bestätigt. Community: 1 Betreiberkonto, 2 klare Tests, 6 übrige unbestätigt. Journal: 1 Betreiberkonto, 11 klare Tests, 3 übrige unbestätigt.

Die Sicherung ist derzeit privat in der Arbeitsumgebung gespeichert. **Eine zusätzliche dauerhafte private Sicherung außerhalb dieser Umgebung fehlt noch.** Es wurde dafür keine öffentliche Datei hochgeladen und kein kostenpflichtiger Speicher gebucht.

## Weitere Reparaturen fertig vorbereitet

Die Sicherheitsreparatur schützt die Verwaltung durch echte Serveranmeldung, beschränkt Nutzerinnen auf ihre eigenen Daten, gibt keine Passwörter oder Passwort-Hashes aus und sperrt unsichere alte Verwaltungs-/Versandrouten. Die bestehende Adminoberfläche bleibt unverändert.

Die private Audiowiedergabe bricht bei späteren Nachlade- oder Suchanfragen nicht mehr allein wegen des 60-Sekunden-Eintrittstickets ab. Eintritt und begrenzte Wiedergabesitzung sind getrennt. Wiedergabe, Pause und Position bleiben erhalten; jede neue Medienanforderung prüft die ursprüngliche Berechtigung. Auch die übergeordneten Routensperren sind integriert. Das ist lokal getestet, kein behaupteter echter iPhone-/Android-Langlauftest.

Die Passwortumstellung ist für beide Kontenbestände gemeinsam vorbereitet. Im Arbeitsspeicher wurden alle **9 Community- und 15 Journal-Originalpasswörter** nach der simulierten sicheren Hashumstellung erfolgreich geprüft. Andere Daten bleiben unverändert. Die tatsächliche Datenbank ist TiDB, nicht normales MySQL/InnoDB. Deshalb gibt es jetzt eine getrennte TiDB-Vorbereitung mit einer gemeinsamen Transaktion und verpflichtender Prüfung einer vorher eingerichteten Schreibpause. Sie wurde **nicht live ausgeführt**. Die Schreibpause aller beteiligten Systeme muss vor einer echten Migration tatsächlich durchgesetzt und geprüft werden; ein erfolgreicher Test ersetzt diesen Nachweis nicht.

Design, kostenlose Originalmeditationen, Mondkalender 2027, Ritual-Sets, Shop- und Webinarlinks bleiben in der Vorschau enthalten. Keine neuen Preise, Texte oder Bilder erfunden; keine echten Beiträge, Konten, Inhalte oder Einträge gelöscht.

## Was vor Live noch fehlt

1. Die verschlüsselte Sicherung zusätzlich dauerhaft und privat außerhalb der Arbeitsumgebung sichern.
2. Die produktive Konfiguration im gemeinsamen Sicherheitsrelease korrigieren: funktionierender DBzugang, ausreichend starke Signierschlüssel und sichere Journal-Adminanmeldung. Der derzeitige Render-Signierschlüssel ist zu kurz. OAuthparameter fehlen ebenfalls; sie werden nicht erfunden. Eine Schlüsselrotation kann eine erneute Anmeldung erfordern, aber keine neuen Nutzerinnenpasswörter.
3. Für die echte gemeinsame Passwortmigration eine kurze überprüfte Wartungs-/Schreibpause aller beteiligten Backends und sonstigen Schreiber einrichten. Erst nach erfolgreicher Gesamtmigration und Zugangsprüfung den Hash-only-Betrieb freigeben.
4. Dauerhaften privaten Audiospeicher bereitstellen und die alten öffentlichen CDN-Ursprungsadressen separat absichern. Ein neuer geschützter Proxy allein macht alte Links nicht privat. Es wurde nichts gelöscht und keine kostenpflichtige Ressource angelegt.
5. Echte Anmeldung sowie private lange Audios auf iPhone/Android und Safari abnehmen. Die bisherigen Play/Pause-Prüfungen liefen in einem mobilen Browser, nicht auf einem physischen Handy.

Diese Punkte sind keine weiteren Designwünsche, sondern konkrete Voraussetzungen für eine sichere gemeinsame Liveumstellung. **„Alles live fertig“ wäre derzeit falsch.**

## Veröffentlichung und Handy-Apps

Wenn die offenen Voraussetzungen konkret geklärt sind, muss die Freigabe ausdrücklich die gemeinsame Veröffentlichung von Sicherheitsreparatur, Datenbankkorrektur, passworterhaltender Migration, neuem Design und Kalender umfassen. Ein passender Freigabesatz wäre:

> Ich gebe die gemeinsame Sicherheits- und Datenbankumstellung einschließlich kurzer Wartungsphase, passworterhaltender Migration und Veröffentlichung des geprüften Designs und Kalenders für Web und passende iOS-/Android-Installationen frei. Keine Nachrichten an Nutzerinnen und keine Löschung von Konten oder Inhalten. Kostenpflichtige Ressourcen nur nach gesonderter Zustimmung.

Dieser Satz ist **noch keine erteilte Freigabe** und ersetzt keine noch offene Speicher- oder Sicherheitsentscheidung. Bis dahin: kein GitHub-Push, Renderdeploy/-neustart, OTA oder Live-Datenbankwrite.

Die native Konfiguration und Runtime **1.0.20** sind unverändert. Für passende vorhandene Installationen ist grundsätzlich ein Update über Expo OTA möglich; aus den bisherigen Änderungen ergibt sich kein zwingender neuer Storebuild. Das tatsächliche Geräte-/Runtime-Matching muss vor der Veröffentlichung geprüft werden. Eine Zusage „nie wieder Storeupdate“ wäre nicht korrekt.

## Prüfung und mögliche frühere Exposition

**891 gezielte lokale Tests** bestanden: 51 tRPC, 114 REST, 99 Medien, 34 Datenbank, 107 Migration, 124 Design, 192 Kalender und 170 Routing. Zusätzlich bestandene TypeScript-/Serverbuild- und frische Webexportprüfungen. Alle vier abschließenden Browserabnahmen erfolgreich: vier Bereiche und drei Seelenplanergebnisse in Handy- und Computerbreite, Kalenderdetails/Links, öffentliche Meditationen mit Play/Pause, Weiterleitungen sowie Admin-Negativtests. Keine Browser-Seitenfehler; keine echte Anmeldung oder Nutzerinnen-Schreibaktion.

Die öffentliche Autorisierung der Mitgliederliste ist im historischen Renderstand spätestens vom **13. März 2026** belegt. Ein tatsächlicher erfolgreicher fremder Datenabruf ist nicht nachgewiesen; fremde Zugriffe lassen sich anhand der verfügbaren Logs aber auch nicht ausschließen. Der heutige Datenbankfehler ist keine rückwirkende Entwarnung. Es wurden keine Nachrichten an Nutzerinnen geschickt.

Technische Einzelbelege liegen im Repository unter `docs/security-review-20261201/active-render-findings-20261203.md`, `audio-longrun-repair.md`, `audio-route-integration.md` und `tidb-password-release.md`. Private Sicherungen, Schlüssel und Konfigurationswerte sind nicht Bestandteil dieses Berichts oder des Checkpoints.
