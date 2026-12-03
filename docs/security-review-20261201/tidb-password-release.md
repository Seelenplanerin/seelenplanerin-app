# TiDB-Passwortmigration – separate Wartungsvariante, keine Livefreigabe

Stand: 03.12.2026. Ausschließlich Codevorbereitung und isolierte synthetische Tests. Keine echte Datenbankverbindung, Netzwerkprüfung, Backupentschlüsselung oder Liveänderung wurde in dieser Teilaufgabe ausgeführt. Render-/Backupbefunde werden separat durch die übergeordnete Prüfung dokumentiert und hier nicht verändert.

## Warum ein eigener Vertrag erforderlich ist

Die übergeordnete lesende Prüfung meldet `8.0.11-TiDB-v8.5.3-serverless` als Engine. Diese Angabe ist keine in dieser Teilaufgabe eigenständig durchgeführte Serverprüfung. TiDB unterstützt nicht den bestehenden MySQL-Vertrag aus `SERIALIZABLE` und vollständigen Next-Key-/Gaplocks. TiDB bietet RR/Snapshot Isolation und RC; pessimistische Zeilensperren verhindern insbesondere keine konkurrierenden Inserts in gescannte Lücken oder leere Tabellen.

Vom Parent bereits gelesene offizielle Grundlagen, ohne zusätzliche Recherche in dieser Teilaufgabe:

- https://docs.pingcap.com/tidb/stable/pessimistic-transaction/ – insbesondere keine Gaplocks; explizites `BEGIN PESSIMISTIC`.
- https://docs.pingcap.com/tidb/stable/transaction-isolation-levels/ – RR/Snapshot Isolation und RC, kein SERIALIZABLE-Vertrag.

`applyPreparedCombinedPasswordMigration` bleibt unverändert ein **MySQL/InnoDB-SERIALIZABLE-Vertrag**. Er ist nicht für dieses TiDB-Ziel freigegeben. Die neue Variante heißt ausdrücklich `applyPreparedTiDBMaintenancePasswordMigration`; es gibt keine Engineerkennung, keine ignorierte Isolationsanweisung und keinen automatischen Fallback vom MySQL-Vertrag.

## Verpflichtende externe Schreibruhe

Der TiDB-Export akzeptiert ausschließlich eine injizierte **dedizierte, ungeteilte, noch nicht in einer Transaktion befindliche Verbindung**, einen im Speicher vorbereiteten gemeinsamen Plan und den verpflichtenden asynchronen Callback `assertExclusiveWriteQuiescence(): Promise<void>`. Weder eine Pool-/Sharedconnection noch eine verschachtelte Transaktion ist zulässig. Der Code erstellt keine Verbindung und lädt keine Livekonfiguration.

**Ohne vorher unabhängig verifiziertes Stilllegen und vollständiges Drainen ALLER anderen DB-Writer keinerlei Freigabe.** Das betrifft alle Appinstanzen, Worker, Jobs, Wartungs-/Importskripte, Adminwerkzeuge, externe Integrationen und bereits laufende Schreibtransaktionen. Ein Wartungsbanner, eine deaktivierte Oberfläche, gestoppte einzelne Instanzen oder ein schreibgeschützter Migrationsnutzer beweisen diesen Zustand nicht. Neue Writer müssen während des gesamten Vorgangs ausgeschlossen bleiben.

Der Callback muss diese externe Bedingung vor dem ersten SQL-Aufruf und erneut unmittelbar vor dem gemeinsamen Commit prüfen. Er liefert bei bestätigtem Zustand `undefined`/void und wirft bei Unklarheit oder Verlust des Zustands. Fehlender Callback, boolesche Flags und nicht-void Rückgabewerte werden abgewiesen. Ein leerer oder stets erfolgreicher Callback ist **kein Nachweis** und darf nicht als Freigabe verwendet werden.

**Der Callback ist ein Operatorvertrag, kein serverseitiger Sperrbeweis.** Die Implementierung kann die Vollständigkeit des externen Nachweises nicht beurteilen. Zwei erfolgreiche Rückgaben beweisen keine kontinuierliche Schreibruhe zwischen oder nach den Aufrufen. Die extern durchgesetzte Sperre für alle anderen Writer muss von vor dem ersten Aufruf bis zur unabhängigen Klärung des endgültigen Transaktionsstatus bestehen bleiben. Auch der letzte erfolgreiche Callback ersetzt diese kontinuierliche Absicherung nicht. Es gibt ausdrücklich keinen Gaplockclaim und keine Behauptung einer realen Tabellensperre.

## Genaues SQL-/Transaktionsprotokoll

1. Den gemeinsamen Plan synchron tief kopieren und validieren, bevor ein Callback oder eine Verbindungsmethode ausgeführt wird. Ungültige Pläne stoppen ohne Datenbankaufruf.
2. Den ersten externen Wartungsnachweis abwarten. Bei Guardfehler bereits hier einen bestmöglichen Rollbackversuch über die verpflichtend dedizierte, zuvor inaktive Verbindung ausführen; kein SQL-Beginn und kein Commit.
3. Ausschließlich für die nächste Transaktion `SET TRANSACTION ISOLATION LEVEL REPEATABLE READ` ausführen; danach ausdrücklich `BEGIN PESSIMISTIC` über `execute`. Kein generisches `beginTransaction()` als Ersatz für den expliziten TiDB-Modus.
4. In fester Reihenfolge **beide** vollständigen Bestände mit `SELECT id, password FROM … FORCE INDEX (PRIMARY) ORDER BY id FOR UPDATE` scannen, einschließlich unveränderter Hashkonten und leerer Bestände. Dies sind TiDB-Zeilensperrscans, keine Insert-/Gap-Sperren. Beide Scans müssen vor dem ersten Update abgeschlossen sein.
5. Vollständige IDs, Anzahl, Einzelpasswortfingerprints und kanonische Bestandsfingerprints beider Tabellen gegen den Plan prüfen. Nur `UPDATE … SET password = ? WHERE id = ? AND BINARY password = BINARY ?` für Klartextkonten; exakt eine betroffene Zeile pro Update ist Pflicht. Andere Konten-/Inhaltsfelder bleiben unberührt.
6. Nach beiden Updatesets beide Tabellen erneut aus derselben Verbindung lesen. Vollständige IDs/Anzahlen, sichere Hashformate und exakte geplante Hashes prüfen; bereits sichere Hashes bytegleich erhalten. **Jedes ursprüngliche Klartextpasswort** aus beiden gescannten Beständen gegen den tatsächlich zurückgelesenen neuen Hash verifizieren, nicht nur ein Beispiel pro Tabelle. Für bestehende Hashkonten ist kein Originalklartext vorhanden; dort wird Hashidentität geprüft.
7. Den zweiten externen Wartungsnachweis abwarten. Erst danach genau einen gemeinsamen `commit()` für beide Tabellen ausführen.

Jeder Guardfehler vor dem Commit sowie jeder Fehler während Einrichtung, Scans, Bestandsprüfung, Update oder Readback führt zum gemeinsamen Rollbackversuch. Fehler bleiben generisch redigiert; keine Treiber-/Callbackdetails, Ursachen, SQL-Parameter, IDs, Kontendaten, Quellpasswörter, Hashes oder Fingerprints werden ausgegeben. Ein initial ungültiger Plan berührt keine Verbindung und benötigt deshalb keinen Rollback.

**Commitunsicherheit bleibt Unsicherheit:** Ein abgebrochener Commitaufruf kann trotz fehlender Bestätigung bereits wirksam geworden sein. Auch ein danach erfolgreicher Rollbackaufruf beweist dann keinen Rückweg. Die Fehlermeldung fordert getrennte Status-/Rollbackbestätigung und verweigert die Releasefreigabe. Bei Commit- oder Rollbackunsicherheit andere Writer nicht wieder starten und nicht automatisch erneut ausführen; unabhängige Zustandsklärung ist erforderlich.

Keine DDL, kein `LOCK TABLES`, kein globales SET, kein automatischer Retry, keine automatische Livekonfiguration, keine neue CLI und kein `--apply`. Die bestehende CLI bleibt ausschließlich offline und zählend. Plan und Snapshots bleiben im Arbeitsspeicher; JavaScript-Zeichenfolgen können nicht sicher nullgesetzt werden und dürfen niemals geloggt oder persistiert werden.

## Isolierte Prüfung

```sh
pnpm exec vitest run --config vitest.security-release.config.ts --reporter=dot
pnpm exec tsc --noEmit --incremental false
```

Die bestehende Testdatei `tests/security-release-migration.test.ts` mit 66 MySQL-/Offline-Tests bleibt unverändert. Die neue Datei `tests/security-tidb-maintenance-migration.test.ts` prüft das explizite TiDB-SQL-Protokoll, beide abgewarteten Guards, initiale und finale Guardfehler samt Rollbackversuchen, fehlende/boolesche Guards, gemeinsamen Commit, Passwort-only-CAS, vollständige Bestands- und Readbackdrift, letzte Originalpasswörter beider Tabellen, Fehler beider Updatesets, idempotente Wiederholung, redigierte Fehler und Commitbestätigungsverlust nach bereits wirksamem Commit. Der Fake bildet absichtlich keine Gaplocks oder reale externe Schreibruhe ab.

Die gezielte Konfiguration enthält ausschließlich diese beiden Dateien, deaktiviert Projekt-Env-Laden mit `envDir: "/dev/null"` und verwendet keine App-Setups. Testdaten sind synthetisch, Verbindungen reine In-Memory-Fakes. Exakte abschließende Testzahlen stehen im Ergebnisbericht dieser Teilaufgabe. Das ist ein Logik-/Regressionsnachweis, **kein Livebeweis** für TiDB, Wartungswirksamkeit oder Serverrollback.

## Echte Freigabe weiterhin offen

Vor einer gesondert genehmigten Ausführung fehlen insbesondere die **reale, vollständig belegte und kontinuierlich durchgesetzte Wartungsverifizierung aller DB-Writer**, die unabhängige Abnahme des dedizierten Verbindungs-/Transaktionsprotokolls am tatsächlichen Ziel und die bereits separat geforderten Backup-/Restore-, Zielidentitäts- und gemeinsamen Loginabnahmen. Diese Datei gibt weder Migration noch Hash-only-Release frei. Kein Adminzugriff, echter SQL-Test, Livewrite, Deploy, Neustart, Commit oder Push gehört zu dieser Teilaufgabe.
