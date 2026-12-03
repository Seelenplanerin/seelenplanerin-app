# Aktiver Renderbefund und Datensicherung – 03.12.2026

## Datenbankursache jetzt belegt

Um 12:55 UTC wurden die Dienstidentität und alle 16 dienstbezogenen Environmentwerte für den bestätigten Renderdienst `srv-d6gr0f0gjchc73cbpdg0`, Workspace `tea-d6gqr9k50q8c73a8o5o0`, ausschließlich per GET gelesen. Die Werte wurden nicht ausgegeben und liegen nur als AES-256-GCM-verschlüsselte private Konfigurationssicherung außerhalb des Repositorys vor. Die anschließende vollständige Metadatenabfrage der Environment Groups lieferte keine mit diesem Dienst verknüpfte Gruppe. Dienstbezogene Werte hätten bei Kollision ohnehin Vorrang. [1] [2]

Host, Port, Datenbankname, Benutzername und URL-Optionen stimmen zwischen der gespeicherten Render-DATABASE_URL und dem vorhandenen funktionierenden Lesezugang überein. **Nur das Passwort unterscheidet sich.** Eine getrennte Verbindung mit der gespeicherten Render-DATABASE_URL und exakt der TLS-/mysql2-Verbindungsform des laufenden Codes scheitert mit `ER_ACCESS_DENIED_ERROR`, MySQL-Fehler 1045, SQLSTATE 28000. Das ist ein belegter Zugangsdatenfehler, kein Nachweis einer gelöschten Tabelle, kein Timeout und kein Grund, TLS abzuschalten. Der funktionierende vorhandene Zugang liest dasselbe logische Ziel mit aktivierter Zertifikatsprüfung.

Der Render-GET zeigt die aktuell gespeicherte Konfiguration, nicht rückwirkend die Umgebung jedes historischen Prozesses. Kein Konfigurationswert wurde geändert und kein neuer Prozess gestartet. Die unabhängige aktuelle Deployabfrage bestätigt weiterhin den aktiven Deploy `dep-db6keagn74is73aeda50`, Commit `c45f98de9345888d56006b5edb571334ef3f1e3b`, live seit 12.10.2026 20:47:44 UTC. Eine Livewiederverbindung des ungesicherten alten Codes wäre weiterhin falsch und wurde nicht vorgenommen.

## Neue Sicherung des bestätigten aktiven Ziels

Am 03.12.2026 um 12:57:13 UTC wurde eine neue vollständige logische Sicherung von **20 Tabellen** erstellt. Der verschlüsselte Render-Konfigurationsnachweis wird vor der Verbindung entschlüsselt und Host, Port und Datenbank müssen exakt übereinstimmen. Für die eigentliche Sicherung wird ausschließlich der bereits vorhandene funktionierende Zugang benutzt; er wurde nicht in Render eingesetzt.

Gesichert wurden Schema, Spalten und alle Zeilen in einer konsistenten Lesetransaktion. Nur SELECT/SHOW, Session-/Snapshotsteuerung und ROLLBACK; kein DML, DDL, Login, Commit oder Appimport. AES-256-GCM, separater privater Schlüssel, Modus 0600, alte Sicherung unverändert erhalten. Wiederlesen der tatsächlich gespeicherten verschlüsselten Datei, GCM-Authentifizierung, vollständiges Entschlüsseln/Dekomprimieren/Parsen, SHA-256-Abgleich und alle Tabellenzeilenzahlen wurden unabhängig geprüft.

Die aktive Engine ist `8.0.11-TiDB-v8.5.3-serverless`. Das neue Backup ist eindeutig dem gespeicherten aktiven Renderziel zugeordnet. Es ist **kein Provider-PITR-Snapshot und noch kein unabhängiges dauerhaftes Offsitebackup**: Datei und separater Schlüssel liegen privat in der Sandbox. Keine öffentliche Uploadadresse erzeugt, keine Kontendaten angehängt. Vor Liveeingriffen bleibt eine getrennte dauerhafte private Sicherung nötig; derzeit ist kein passender privater Dateispeicherkonnektor aktiviert.

Anonyme Bestandszahlen: **9 Communitykonten**, **15 Journalkonten**, **9 Einträge in der Seelenakademie-Warteliste**. Das sind nicht automatisch verschiedene echte Personen. Die frühere inhaltliche Einordnung bleibt: Community 1 Betreiberkonto, 2 klar benannte Tests, 6 übrige unbestätigt; Journal 1 Betreiberkonto, 11 klare Tests, 3 übrige unbestätigt. Ohne weitere Betreiberzuordnung wird daraus keine angeblich exakte echte Kundinnenzahl gemacht.

## Passworterhaltung ohne echte Migration geprüft

Die neue aktive Sicherung wurde anschließend ohne Netzwerk-/DBzugriff ausschließlich im Arbeitsspeicher gegen den gemeinsamen Zwei-Tabellenplaner/-anwender simuliert. **9/9 Community- und 15/15 Journalpasswörter** wurden nach der Hashumstellung mit dem unveränderten jeweiligen Originalpasswort erfolgreich verifiziert. Sämtliche anderen Felder blieben unverändert; genau ein gemeinsamer simulierter Commit. Keine Klartext- oder Hashausgabe, keine Klartextkopie, kein Planfile und keine echte Bestandsmigration.

Der bestehende MySQL-Anwender verlangt SERIALIZABLE und vollständige Next-Key-/Gaplocks. **Dieser Vertrag passt nicht zur aktiven TiDB-Engine.** TiDB unterstützt keine entsprechenden Gaplocks, und FOR UPDATE verhindert keine neuen Zeilen im gescannten Bereich. Eine stille Herabstufung ist deshalb verboten. Für TiDB wird ein getrennter, ausdrücklich wartungsgebundener Vertrag benötigt: alle anderen Schreiber nachweislich stillgelegt, eine dedizierte pessimistische Transaktion über beide Bestände, vollständige Vorher-/Nachherprüfung und gemeinsame Freigabe. Der isolierte Logiktest beweist keine realen TiDB-Sperren. [3] [4]

Diese separate TiDB-Variante ist inzwischen vorbereitet: `applyPreparedTiDBMaintenancePasswordMigration`, explizites nächsttransaktionales RR und BEGIN PESSIMISTIC, verpflichtender asynchroner externer Schreibruhenachweis vor SQL und unmittelbar vor Commit, keine boolesche Scheinfreigabe. Beide Bestände vollständig prüfen, Passwort-only-CAS und Originalpasswort-Readback, ein gemeinsamer Commit/Rollbackversuch. 107/107 isolierte Migrationstests bestanden, davon 66 unveränderte MySQL-/Offlinetests und 41 TiDB-Wartungsfälle. Der Callback ist kein serverseitiger Sperrbeweis; reale kontinuierliche Schreibruhe aller Writer bleibt vor einer echten Ausführung zwingend offen. Keine Liveverbindung/-migration. Details: `tidb-password-release.md`.

## Konfiguration und Audio: konkrete übrige Livepunkte

Der dienstbezogene JWT-Signierschlüssel existiert, ist aber **kürzer als die vom sicheren Code verlangten 32 Zeichen**. Ein separater Community-Sitzungsschlüssel fehlt. Das bisherige Rauhnächte-Adminpasswort ist vorhanden; ein zugehöriger Passwort-Hash ist noch nicht gesetzt. Die neuen Journal-Adminparameter fehlen. App-ID, Owner-ID und OAuthserver sind in den gelesenen Renderwerten ebenfalls nicht vorhanden. Fehlende OAuthwerte dürfen nicht erfunden werden; der vorhandene passwortbasierte Adminweg bleibt der konkret verfügbare Ansatz. Produktionskonfiguration und tatsächliche Anmeldung müssen zusammen mit dem Sicherheitsrelease abgestimmt werden. Keine echte Anmeldung durchgeführt, weil sie Bestandsdaten verändern könnte.

PRIVATE_AUDIO_ROOT fehlt und PRIVATE_AUDIO_REQUIRE_LOCAL ist nicht eingeschaltet. Die aktive Datenbank enthält zwei Premium-Meditationen mit Quellen; das beweist weder privaten Ursprungszugriff noch persistenten privaten Speicher. Private lokale Originaldateien, dauerhaftes Produktionsziel und Schutz der alten öffentlichen CDNadressen sind noch nicht eingerichtet. Der neue Proxy kann alte Links oder bereits heruntergeladene Bytes nicht widerrufen.

Der Audio-Langlauffix trennt 60-Sekunden-Eintrittsticket und feste maximal zweistündige, spätestens mit der Ursprungssitzung endende Playback-Lease. Jede neue GET-/HEAD-/Range-Anforderung prüft die ursprüngliche Berechtigung; Playerposition und Pause bleiben erhalten. Die nachträglich erkannte globale Pfadsperre wurde integriert korrigiert. `/playback` ist nur GET, HEAD darf weder Tickets erzeugen noch tauschen. **114 REST- und 99 Medientests bestanden**, einschließlich echter Guard-/Handlerintegration mit synthetischen Quellen und Range nach 75 Sekunden. Kein echter iOS-/Android-/Safari-Langlauf behauptet. Einzelheiten: `audio-longrun-repair.md` und `audio-route-integration.md`.

## Keine Veröffentlichung

Kein GitHub-Push, Renderdeploy/-restart, OTA, DBwrite, echte Migration, Mail, Push, Konten-/Inhaltslöschung oder kostenpflichtige Ressource. Neues Design, Kalender und Sicherheitsreparaturen bleiben Vorschau. Der aktuelle Render-API-Schlüssel musste nicht nochmals angefordert werden.

Die frühere Expositionsbewertung bleibt: öffentliche Autorisierung der Mitgliederschnittstelle spätestens im erfolgreichen Renderstand vom 13.03.2026 belegt; kein erfolgreicher Fremddownload nachgewiesen, fremde Zugriffe anhand der verfügbaren Logs weder bewiesen noch ausgeschlossen. Der heutige Zugangsdatenfehler ist keine rückwirkende Entwarnung.

Ergänzende Logprüfung um 13:05 UTC ausschließlich lesend und redigiert: HTTP200, letzte100 zurückgegebene Anwendungslogzeilen seit01.12., weitereZeilen vorhanden;33 erkannte Pool-/Verbindungsresetmeldungen, keine1045-/Failed-query-Treffer in genau diesem Fenster. Keine Rohmeldungen/IPs/Kontenwerte gespeichert oder ausgegeben. Das bestätigt weder den historischen Prozesswert noch die Abwesenheit fremderRequests. Aktuelle direkte Credentialprüfung und gespeicherte Konfiguration sind davon getrennte Belege.

## References

[1]: https://api-docs.render.com/reference/get-env-vars-for-service "Render: Read service environment variables"
[2]: https://render.com/docs/configure-environment-variables "Render: Environment variables, groups and precedence"
[3]: https://docs.pingcap.com/tidb/stable/pessimistic-transaction/ "TiDB: Pessimistic transactions and differences from MySQL"
[4]: https://docs.pingcap.com/tidb/stable/transaction-isolation-levels/ "TiDB: Transaction isolation levels"
