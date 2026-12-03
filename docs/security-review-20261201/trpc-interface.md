# tRPC – lokale Schnittstellenabstimmung

Stand: 2026-12-01, lokal fertiggestellt. Vollständiger Befund und Rollen-Audit: `trpc.md`.

Router nutzt `protectedAudioUrlFor(id: number | "mantra")`. `meditations.list`, `listAll` und `premiumMedia` geben private Audios nur als geschützte Referenzen aus; Metadaten haben explizite Ausgabefelder. `communityPremiumMedia()` bleibt serverinterner Ursprung.

In `server/db.ts` wurden nur Konto-/QA-Funktionen und der Import von `community-password.ts` geändert. `getPool`/`withRetry` bleiben beim Parent.

Migration: `scripts/security-community-password-migration.ts` hat nur offline/dry-run-CLI, keine DB-Verbindung und kein Apply-CLI. Exportierte Transaktionsfunktion ausschließlich mit Mocks geprüft. Keine echte Migration ausgeführt.

Admin-UI bytegleich, sichere Anmeldung benutzbar. **Parentkorrektur umgesetzt:** autorisierte Adminerstellung/-reset akzeptiert vorhandene Eingaben ab sechs Zeichen, hasht sicher und erzwingt unter zwölf Zeichen `mustChangePassword=1`; selbst gesetzte Passwörter brauchen zwölf Zeichen. Kein neuer Defaultwert, Passwortmails weiter gesperrt. Eigene Regression deckt Erstellung, Reset, Sessionwiderruf und anschließenden sicheren Selbstwechsel ab.

Parent-Aufmerksamkeit: `server/email.ts` außerhalb meines Scopes protokolliert noch Empfänger und rohe Providerfehler in Broadcast-/Academy-Helfern. Routerantworten sind bereinigt. Helferlogs bitte separat redigieren.

Tests: eigene Konfiguration **51/51**; auf Anweisung vollständig gemockte `tests/redesign-auth.test.ts` fachlich angepasst und nur diese Datei separat ausgeführt: **20/20**. Keine Testkonfiguration überschrieben, keine gesamte historische Suite. `pnpm exec tsc --noEmit --pretty false` und `git diff --check`: Exit 0. Keine externen Dienste/Render/DB aufgerufen.
