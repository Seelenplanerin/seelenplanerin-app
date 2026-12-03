# Gemeinsame atomare Passwortmigration – vorbereitet, nicht live ausgeführt

Stand: 01.12.2026, Ausgangspunkt `ae9493c2`. Nur neue Vorbereitung und synthetische Tests; keine echte DB-Verbindung, Migration, Backupentschlüsselung, Veröffentlichung, Konten-/Inhaltslöschung oder Änderung vorhandener Offline-/Backupwerkzeuge.

## Vorbereitet

`scripts/security-combined-password-migration.ts` ersetzt für eine spätere **gemeinsame** Migration nicht die Bestände, sondern stellt einen separaten injizierbaren Planer/Anwender bereit. Nicht nacheinander die beiden vorhandenen Einzelanwender aufrufen: Ihre getrennten Commits wären kein atomarer Gesamtvorgang. Die App importiert/ruft den neuen Anwender nicht auf.

Der Planer akzeptiert ausschließlich ein bereitgestelltes Exportobjekt mit `community_users` und `seelenjournal_clients`, jeweils Arrays mit `id` und `password`. Journal verwendet tatsächlich `seelenjournal_clients.id` und `.password`, **nicht** `clientId` oder `passwordHash`. Journal-Login und Community verwenden laut bestehendem Code denselben scrypt-Hash-/Prüfvertrag. Auch kurze und Unicode-Altpwörter werden ohne Normalisierung erhalten; gültige aktuelle sowie bestehende unterstützte ältere scrypt-Hashes bleiben bytegleich.

Der Arbeitsspeicherplan enthält für **jede** ID einen Passwortfingerprint, den kanonischen vollständigen Bestandsfingerprint und nur für Klartextkonten einen neuen Hash; keine Klartextpasswörter oder fremden Exportfelder. Unbekannte/fehlerhafte erkennbare Hashkodierungen und mehrdeutige Hashkandidaten werden abgewiesen statt nochmals gehasht. Solche Fälle benötigen gesonderte Prüfung, keine Passwortzurücksetzung. Plan, Fingerprints und Hashes sind trotzdem sensibel: weder ausgeben noch persistieren.

Der injizierte Anwender kopiert/validiert den Plan vor dem ersten `await`, setzt für die nächste Transaktion `SERIALIZABLE`, ruft genau einmal `beginTransaction()` auf und sperrt dann **beide vollständigen Primärschlüsselbereiche**, einschließlich unveränderter Hashkonten und leerer Tabellen, in fester Reihenfolge per `SELECT id, password … FORCE INDEX (PRIMARY) ORDER BY id FOR UPDATE`. Beide Sperrscans müssen vor dem ersten Update abgeschlossen sein. Danach werden vollständige IDs/Anzahlen und sämtliche Passwortfingerprints gegen den Plan geprüft. Nur `UPDATE … SET password = ? WHERE id = ? AND BINARY password = BINARY ?` ist vorgesehen; jede Aktualisierung muss genau eine Zeile betreffen. Kein `LOCK TABLES`, DDL oder impliziter Zwischencommit.

Nach den Updates **beider** Tabellen werden beide Bestände erneut aus der injizierten Verbindung gelesen. IDs, Anzahl, sichere Hashformate, exakte erwartete neue Hashes und unveränderte alte Hashes müssen stimmen. **Jedes ursprüngliche Klartextpasswort** aus dem gesperrten Arbeitsspeicherbestand wird gegen den tatsächlich zurückgelesenen neuen Hash verifiziert. Für bereits sichere Hashkonten gibt es absichtlich kein bekanntes Originalklartextpasswort; dort wird Hashidentität geprüft. Erst danach folgt ein gemeinsamer `commit()`. Jeder Fehler ab dem Transaktionsversuch löst einen gemeinsamen Rollbackversuch aus; Treibermeldungen, Parameter, IDs, Pfade, PII und Fehlerursachen werden nicht weitergereicht. Ein fehlgeschlagener Commit/Rollback kann technisch einen ungewissen Zustand bedeuten: **niemals bestätigten Rollback oder Releasefreigabe daraus ableiten**; die neutrale Fehlermeldung verlangt unabhängige Statusbestätigung.

Wiederholung: Nach erfolgreicher Migration erzeugt ein **frischer** Plan null Updates und lässt alle Hashes unverändert. Ein alter Klartextplan wird bei erneutem Anwenden als veralteter Snapshot abgewiesen. JavaScript-Zeichenfolgen lassen sich nicht garantiert nullen; interne Snapshotreferenzen werden im `finally` verworfen. Kein Plan und kein Export darf geloggt, als Testreport angehängt oder auf Platte geschrieben werden.

## Ausschließlich zählende Offline-CLI

Optionaler Aufruf durch eine separat berechtigte Person auf einem bereits bereitgestellten, zugriffsgeschützten Offlineexport:

```sh
pnpm exec tsx scripts/security-combined-password-migration.ts --input /secure/provided-export.json
```

Nur anonyme Gesamt-/Hash-/Migrationsanzahlen je Tabelle und `databaseTouched:false`, `filesWritten:false`. Kein `--apply`, `--plan`, Ausgabepfad, DB-Client, Netzwerk, `.env`-Laden oder Dateischreiben; unbekannte Optionen werden vor dem Einlesen verworfen. Der Export ist Eingabe, kein von diesem Werkzeug erzeugtes Klartextartefakt. Diesen Beispielaufruf hier **nicht mit einem echten Export ausgeführt**. Die CLI ist kein Live-Migrationswerkzeug.

## Isolierter Nachweis

```sh
pnpm exec vitest run --config vitest.security-release.config.ts --reporter=dot
```

Abschließender isolierter Lauf: **66/66 Tests bestanden**. Zusätzlich `pnpm exec tsc --noEmit --incremental false` und `git diff --check` erfolgreich. Keine historische Gesamtsuite und keine echte Exportprüfung ausgeführt.

Die eigene Konfiguration verwendet unter POSIX `/dev/null` als nicht lesbares Env-Verzeichnis: Vite lädt keine Projekt-`.env`; keine App-Setups oder historischen Suiten. Alle Verbindungen sind transaktionale Fakes, CLI-Exportlesen ist im Speicher gemockt; es entstehen keine Klartext-/Plan-/Backupdateien. Die Tests prüfen einen Commit für beide Tabellen, Sperren vor Updates, Journalfehler mit Community-Rollback, ID-/Bestands-/Passwortdrift einschließlich schon sicherer Hashkonten, falsche neue Hashes trotz formal sicherem Format, Nachlesefehler, optimistische Konflikte, Fehlerredaktion, Commit-/Rollbackunsicherheit, nur Passwortspalten, Idempotenz und die count-only CLI. Das ist ein isolierter Logiknachweis, **kein Beleg für Sperr- oder Rollbackgarantien eines realen Servers**.

## Liveausführung ausdrücklich offen

Vor jeglichem separat freizugebenden Livevorgang: aktive DB-Identität eindeutig bestätigen, aktuelles wiederherstellbares Backup unabhängig dauerhaft sichern, gemeinsame Releaseplanung und Anmeldetests abnehmen. Eine dedizierte, noch nicht in Transaktion befindliche Verbindung und echte Transaktionstabellen sind Pflicht; keine Pool-/Sharedconnection, keine verschachtelte Transaktion, keine automatischen Retries bei ungewissem Commit.

**Die konkrete Engine muss vollständige transaktionale Next-Key-/Bereichssperren inklusive Inserts in leere Tabellen unter `SERIALIZABLE` nachweislich unterstützen.** `FOR UPDATE` allein ist kein engineunabhängiger Schutz vor Phantomen. Insbesondere die zuvor erwähnte TiDB-Kandidatenkonfiguration ist damit nicht abgenommen; fehlende/abweichende Gaplock- oder Isolationseigenschaften blockieren die Verwendung dieses Vertrags. Ein Adapter darf die Isolationsanweisung nicht ignorieren. Keine automatische Herabstufung, kein behaupteter realer Tabellenlock. Die reale Sperrsemantik und Fehler-/Rollbackprüfung sind noch offen und dürfen nicht in dieser Offlineaufgabe getestet werden.

Erst nach gesonderter Freigabe darf eine Betreiberin einen passenden bereits geprüften Connection-Adapter injizieren. Ein Hash-only-Release bleibt vor der erfolgreichen gemeinsamen Migration und Loginabnahme gesperrt. Kein Push, Deploy, Neustart, OTA, echter Schreibzugriff oder Live-Erfolgsnachweis ist Teil dieses Stands.
