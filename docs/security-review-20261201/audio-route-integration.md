# Private Audio: übergeordnete Routenintegration

**Stand:** 3. Dezember 2026. Ausgangspunkt: unveröffentlichter Checkpoint `ae9493c2` einschließlich vorhandenem Audio-Langlaufpatch. Nur lokale Änderungen an Pfadfreigaben, gezielten vorhandenen Tests und diesem Bericht. Keine Veröffentlichung, kein Commit/Push/Deploy/Restart, keine Browserarbeit, keine echten DB-/Mediennetzwerkaufrufe und keine neuen Ressourcen.

## Befund und Fix

Der Audio-Patch registriert `GET /api/private-audio/:id/playback`, aber der globale REST-Filter und der Preview-Guard ließen bisher nur den Medienpfad und `/ticket` durch. Dadurch wurde der authentifizierte Tickettausch vor seinem Handler mit 404 (Produktion) bzw. 403 (Preview) blockiert.

Beide Freigaben erlauben nun `/playback` ausschließlich per **GET**. Außerdem wird HEAD für `/ticket` und `/playback` vor der globalen HEAD→GET-Normalisierung abgewiesen: Express darf weder ein Eintrittsticket per HEAD erzeugen noch eines tauschen. Der unveränderte Audio-Handler prüft den Austausch weiter selbst auf GET. Medien-GET/HEAD bleiben freigegeben und live autorisiert. Die bisherigen ID-Muster (`mantra` bzw. positive numerische ID) bleiben unverändert; nachgeschaltete Audio-ID-Prüfungen bestehen weiter.

Preview erlaubt keine zusätzlichen POST-/PUT-/PATCH-/DELETE-Anfragen. Andere REST-/Preview-Freigaben bleiben unverändert. HEAD auf Ticketaktionen endet im globalen REST-Filter mit 404, in Preview bereits mit 403.

## Regression und lokale Verifikation

Vor dem Fix reproduzierten die gezielten Tests die Integration: REST-Routentest 5 fehlgeschlagene / 22 erfolgreiche Tests, Medien-Routentest 1 fehlgeschlagener / 35 erfolgreiche Tests. Dabei wurde auch die bisher erlaubte HEAD-Ticketerzeugung nachgewiesen.

Nach dem Fix erfolgreich ausgeführt:

```text
pnpm exec vitest run --config vitest.security-rest.config.ts
6 Dateien bestanden, 114/114 Tests bestanden
  security-rest-routes.test.ts        27
  security-rest-journal.test.ts       51
  security-rest-primitives.test.ts    17
  security-rest-handshake.test.ts      8
  security-rest-oauth.test.ts          3
  security-rest-admin-client.test.ts   8

pnpm exec vitest run --config vitest.security-media.config.ts
5 Dateien bestanden, 99/99 Tests bestanden
  security-media-routes.test.ts       36
  security-media-player.test.ts       13
  security-media-source.test.ts       27
  security-media-client.test.ts       22
  security-media-bundle.test.ts        1

pnpm exec tsc --noEmit --pretty false
bestanden, keine TypeScript-Fehler

git diff --check
bestanden
```

Neu hinzugefügt: vier REST-Testfälle (je zwei IDs für Klassifizierung und Produktionsrouting) sowie ein Medien-Integrationstest. Der vorhandene Preview-Test wurde erweitert, nicht ersetzt: numerische ID und `mantra`, geschützte GET-Ticket-/Playback-Endpunkte, Medien-HEAD, abgewiesene HEAD-Ticketaktionen, Writes und unbekannte Pfade.

Die REST-Tests führen `createRestApp()` samt echten globalen REST-/Preview-Guards über ausschließlich lokalen Loopback aus; nachgelagerte Audio-Handler sind dort absichtlich gemockt und antworten 401. Der zusätzliche Medienfall führt den echten globalen REST-Guard und echte Ticket-/Playback-/Medienhandler im Speicher aus: HEAD erreicht keine Auth-/Assetprüfung, anonymer Austausch scheitert, dasselbe Ticket bleibt für den berechtigten GET verwendbar, Replay scheitert, Medien-GET/HEAD/Range funktionieren nach 75 Sekunden und Logout blockiert erneut vor Quellenöffnung. DB und Medienquelle bleiben gemockt. Keine historische Gesamtsuite ausgeführt. Die bekannte Vite-CJS-Deprecation-Warnung bleibt eine Tooling-Warnung.

## Genau geänderte Dateien dieses Teilauftrags

- `server/security-rest-policy.ts`
- `server/_core/index.ts`
- `tests/security-rest-routes.test.ts`
- `tests/security-media-routes.test.ts` (nur gezielte Ergänzung zum vorhandenen Audio-Agentpatch)
- `docs/security-review-20261201/audio-route-integration.md` (neu)

Andere bereits im gemeinsamen Working Tree vorhandene Parent-/Agentänderungen wurden nicht bearbeitet. Audio-Implementierung, Langlaufdokumentation, Design, Admin und Datenbankcode bleiben unverändert. Die in `audio-longrun-repair.md` dokumentierten Speicher-/CDN-/Prozess-/Geräte- und Live-Abnahmegrenzen gelten unverändert; dieser lokale Integrationsfix ist kein Produktionsnachweis.
