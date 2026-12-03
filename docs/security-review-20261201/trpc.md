# Interne Sicherheitsprüfung – tRPC

Stand: 2026-12-01, Ausgangscheckpoint `895639bc`. Ausschließlich lokale Vorbereitung und isolierte Tests. Keine Veröffentlichung, kein Push, keine Renderänderung, keine externen Neustarts, keine Migration/DB-Abfrage oder DB-Schreiboperation, keine Nachrichten und kein echter Kundinnenlogin durch diesen Agenten. Ein vorhandener Dateiwatcher meldete parallel Compilerstände; ich habe keinen Dienst gestartet oder neu gestartet. Änderungen anderer Agenten im gemeinsamen Arbeitsbaum sind nicht Teil dieses Berichts.

## Befunde und lokale Gegenmaßnahmen

1. **QA-Vertraulichkeit:** Der vorhandene Mitgliedspfad entfernte lediglich fremde E-Mail-Adressen, gab aber weiterhin fremde Fragen/Antworten aus. Neue DB-Funktion `getCommunityQuestionsByEmail` beschränkt die Abfrage auf die verifizierte E-Mail; der Router filtert zusätzlich nach Eigentümerin. Admin sieht alle. `ask` ignoriert vom Client gelieferte `von`/`vonEmail` vollständig.
2. **Kennwörter:** Klartextauthentifizierung entfernt. Nur strikt geparste gesalzene scrypt-Formate sind gültig. Neue Hashes: N=32768, r=8, p=1, 16-Byte-Zufallssalz, 32-Byte-Ausgabe; vorhandenes gesalzenes scrypt-Format bleibt lesbar. Loginprüfung asynchron. Auch direkte Konten-DB-Helper hashen Klartext vor Writes und erlauben nur explizite Schreibfelder. Selbst gesetzte neue Passwörter benötigen zwölf Zeichen. Um die bytegleich belassene AdminUI kompatibel zu halten, werden **nur für autorisierte Adminerstellung/-reset** bestehende Eingaben ab sechs Zeichen akzeptiert und unter zwölf Zeichen zwingend mit `mustChangePassword=1` gespeichert; keine neuen Defaultpasswörter werden eingeführt. Keine Hashes, Kennwörter oder zukünftigen Providerfelder in Kontoantworten: explizite Ausgabe-/Select-Allowlisten für Mitglied und Admin.
3. **Passwortmails:** `email.sendWelcome` und `email.sendPasswordReset` lehnen selbst echte Admins explizit ab. Automatischer Mailversand aus `communityUsers.create` entfernt. Kein Versand wurde getestet oder ausgelöst. Rückgabetyp bleibt für die unveränderte AdminUI kompatibel.
4. **Sitzungen/Rollen:** Community-Claims streng validiert; fehlende Signierschlüssel, DB-Ausfall, gelöschte/inaktive Konten, Klartextkonten, Ablauf und manipulierte Tokens bleiben geschlossen. Frischer serverseitiger Kontenabgleich pro Zugriff. Passwortfingerprint bindet alle Community-Sitzungen an das aktuelle Passwort: nach Änderung sind alle alten Tokens ungültig. Nur die berechtigte Selbständerung erhält einen neuen Token. Eigene Schreibidentität wird aus der Sitzung abgeleitet, nicht aus dem Input. Mitglied darf Passwortpflicht nicht ohne neues Passwort löschen oder eigenständig setzen. Bestehender signierter Adminpfad bleibt nutzbar, einschließlich `system.notifyOwner` über bestehende Adminprüfung.
5. **Private Audios:** Mit Private-Audio-Vertrag abgestimmt. `meditations.list`, `listAll` und `premiumMedia` liefern für private Audios ausschließlich `protectedAudioUrlFor(...)`; Audio-Metadaten werden explizit ausgewählt. `publicList` liefert nur aktive öffentliche Audios. `communityPremiumMedia()` bleibt nur serverinterne Ursprungsauflösung. Stream-/Ticketprüfung liegt beim Private-Audio-Agenten.
6. **Fehler/Logs:** tRPC-HTTP-Fehler enthalten keine Stacks und keine internen Treiberfehlermeldungen bei internen Fehlern. Kontenhelper und Sitzungsausfälle geben generische Fehler aus. Router reicht SMTP-/Broadcast-/Storage-/Push-Providerfehler nicht roh an Clients weiter und loggt in seinen Catch-Blöcken keine Fehlerobjekte. `auth.me` gibt nur Profilfelder/Rolle zurück, keine Providerkennung oder -tokens. Cache-Control/Vary zentral auf tRPC-Verfahren.
7. **Codes:** Verwaltungsverfahren bleiben admin-only; neue Rauhnächte-Codezeichen verwenden kryptografisches `randomInt` statt `Math.random`. Das öffentliche bestehende Codevalidierungsverfahren ist keine Community-Sitzung und erteilt keine Adminrechte.

## Vollständige Rollen-Auditliste

Legende: **Ö** öffentlich; **C** serverseitig verifizierte aktive Community-Sitzung; **A** verifizierter Admin (bestehendes signiertes Admin-Token oder serverseitig aufgelöste OAuth-Adminrolle). C-Token allein ist nie A. **C/A eigen** bedeutet C nur für die eigene Sitzung, A darf Konten verwalten.

| Verfahren | Rolle / zusätzliche Grenze |
|---|---|
| `system.health` | Ö, reines Lebenszeichen |
| `system.notifyOwner` | A |
| `auth.me` | Ö; nur serverseitig aufgelöstes OAuth-Profil oder null; kein Community-/Admin-Loginersatz |
| `auth.logout` | Ö; löscht bestehendes OAuth-Cookie; Community hat separate Logoutprozedur |
| `email.verifySmtp` | A, bereinigte Antwort |
| `email.sendWelcome` | A und anschließend immer gesperrt; kein Passwortversand |
| `email.sendPasswordReset` | A und anschließend immer gesperrt; kein Passwortversand |
| `email.sendBroadcast` | A; nur Consent-Empfänger, bereinigte Fehlerantwort |
| `meditations.publicList` | Ö, ausschließlich aktive öffentliche Audios |
| `meditations.premiumMedia` | C/A, ausschließlich geschützte Streamreferenz |
| `meditations.list` | C/A, aktive Liste, private Ursprünge ersetzt |
| `meditations.listAll` | A, private Ursprünge ersetzt |
| `meditations.create` | A |
| `meditations.update` | A |
| `meditations.delete` | A |
| `communityUsers.login` | Ö; Passwort-/Aktiv-/Hashprüfung, IP-/Kontenlimit |
| `communityUsers.me` | C, ausschließlich eigenes öffentliches Profil |
| `communityUsers.logout` | C, widerruft vorgelegtes Community-Token |
| `communityUsers.recovery` | Ö, statische Kontaktantwort, keine Freischaltung/Passwortmail |
| `communityUsers.list` | A, keine Kennwörter/Hashes/Providerfelder |
| `communityUsers.create` | A, Hashwrite, keine Passwortmail |
| `communityUsers.update` | C/A eigen; eigene Identität serverseitig; Passwortänderung widerruft alte Sessions |
| `communityUsers.delete` | A |
| `communityUsers.updateEmailConsent` | C/A eigen |
| `communityUsers.getEmailConsent` | C/A eigen |
| `push.registerToken` | Ö ohne Kontenzuordnung; bei beanspruchter Zuordnung C und E-Mail ausschließlich serverseitig |
| `push.tokenCount` | A |
| `push.stats` | A |
| `push.sendToAll` | A |
| `push.history` | A |
| `academy.joinWaitlist` | Ö, keine Konten-/Rechtefreischaltung; bestehender Benachrichtigungspfad |
| `academy.listWaitlist` | A |
| `communityQA.list` | C eigene Fragen/Antworten; A alle |
| `communityQA.ask` | C/A; Identität serverseitig, kein Broadcast privater Fragen |
| `communityQA.answer` | A |
| `communityQA.delete` | A |
| `raunaechte.validateCode` | Ö; code-/gerätegebundener bestehender Rauhnächte-Pfad, kein Community-/Adminrecht |
| `raunaechte.generateCodes` | A |
| `raunaechte.listCodes` | A |
| `raunaechte.deactivateCode` | A |
| `raunaechte.stats` | A |
| `raunaechteWaitlist.list` | A |
| `storage.uploadAudio` | A |

## Nicht ausgeführte Passwortbestandsmigration

Werkzeug: `scripts/security-community-password-migration.ts`. CLI hat **keinen DB-Treiber, kein .env-Loading, keine Verbindungsfunktion und keinen --apply-Pfad**. Standard ist Offline-Dry-run mit anonymen Zählwerten. Optionaler Plan wird nur exklusiv als Modus 0600 geschrieben und enthält keine Klartextpasswörter/E-Mails; er enthält sensible Hashes und SHA-256-Vorbedingungen und muss trotzdem wie ein Geheimnis behandelt werden. Exporte/Pläne niemals ins Repository oder in Aufgabenmeldungen aufnehmen. Kein echter Export wurde hier gelesen oder erstellt.

Das getrennt exportierte `applyPreparedPasswordMigration(connection, plan)` akzeptiert nur eine vom separat autorisierten Operator injizierte Verbindung. Eine Transaktion sperrt den vollständigen Bestand, validiert Snapshot/Anzahl, aktualisiert mit `WHERE id = ? AND BINARY password = BINARY ?`, verlangt exakt eine betroffene Zeile pro Update und prüft vor Commit, dass **kein Klartext/unkanntes Format mehr vorliegt**. Jeder Konflikt/Fehler führt zum Rollback. Diese Funktion wurde ausschließlich mit In-Memory-Mocks ausgeführt. Erfordert vor realem Einsatz bestätigtes Backup, InnoDB/geeignete Transaktionsisolation, Wartungsfenster gegen konkurrierende Schreibpfade sowie separat freigegebenen Ausführungsplan.

Beispiel für spätere explizit autorisierte **Offline-Vorbereitung**, hier nicht auf echten Daten ausgeführt:

```text
pnpm exec tsx scripts/security-community-password-migration.ts --input /secure/export.json
pnpm exec tsx scripts/security-community-password-migration.ts --input /secure/export.json --plan /secure/password-plan.json
```

## Tests / Integrität

- `pnpm exec vitest run --config vitest.security-trpc.config.ts`: **51/51 bestanden**, drei eigene Dateien. DB/SMTP/Push/Storage/Notifications ausschließlich Mocks; Netzaufrufe gesperrt. Migration ausschließlich Mocktransaktionen und kurzlebige synthetische Offlinefixtures.
- `pnpm exec tsc --noEmit --pretty false`: **Exit 0** zum Prüfzeitpunkt.
- `git diff --check`: **Exit 0** zum Prüfzeitpunkt.
- Keine gesamte historische Suite ausgeführt oder bestehende Testkonfiguration geändert. Auf Parent-Anweisung wurde ausschließlich die gelesene und vollständig gemockte `tests/redesign-auth.test.ts` fachlich auf Hash-only-Login, asynchrone Prüfung und private QA-/Audioausgaben angepasst: `pnpm exec vitest run --config vitest.redesign.config.ts tests/redesign-auth.test.ts` – **20/20 bestanden**.
- `app/admin.tsx` unverändert, SHA-256 vorher/nachher: `181cbccabb17095ffe25fb3a08a4c7431ddc7c1d54ad5c796d9bce6c38f41651`.

## Echte offene Releaseblocker / Scopegrenzen

1. **Bestandsmigration nicht ausgeführt:** Klartextkonten müssen vor dem geplanten Release atomar migriert und Null-Klartext-Nachprüfung bestätigt werden; sonst verweigert der gehärtete Server bewusst deren Login. Parent verwaltet Backup/Expositionshistorie und reale Ausführungsfreigabe. Der derzeitige Livezustand wird durch lokale Änderungen nicht behoben.
2. **Passwortmail absichtlich gesperrt:** Bestehende autorisierte Adminerstellung/-reset ab sechs Zeichen funktionieren wieder mit sicherem Hash und erzwungener Wechselpflicht. Die bytegleich belassene UI zeigt beim nachfolgenden Mailversuch weiter ihren bestehenden Fehler-/manuellen Übergabehinweis; Versand von Passwörtern bleibt unzulässig. Keine Offline-/E-Mail-/PIN-Freischaltung wurde ergänzt.
3. **Bestehende Mailhelper außerhalb Dateiscopes:** `server/email.ts` hat in Broadcast-/Academy-Helfern noch Empfänger-/Providerfehlerlogs. Routerantworten sind bereinigt, Helferlogs selbst müssen vom zuständigen Parent gehärtet werden. Nicht in dieser Prüfung aufgerufen.
4. **Community-Logout/Anmeldelimit derzeit pro Prozess:** Passwortänderung, Kontosperrung und Löschung werden bei jedem Zugriff DB-basiert wirksam, aber explizite Logout-Nonce-Liste und Loginzähler sind nicht instanzübergreifend/persistent. Vor Mehrinstanzbetrieb oder bei verbindlichem Logout über Neustarts hinweg ist ein dauerhafter Widerrufs-/Rate-Limit-Speicher erforderlich.
5. **Bereits veröffentlichte Audio-Ursprünge:** Routerpatch ist kein Widerruf alter öffentlicher URLs. Private-Audio-Agent/Parent verantworten reale Ursprungsentöffentlichung und Rolloutfreigabe; hier keine externen Maßnahmen.
