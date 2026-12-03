# Private Audio: begrenzte Langlauf-Wiedergabe repariert

**Stand:** 1. Dezember 2026. **Ausgangspunkt:** unveröffentlichter Checkpoint `ae9493c2` (`ae9493c`). Ausschließlich lokale Code-/Teständerungen. Kein Commit/Push, Deploy, Login, DB-Schreibzugriff, Audionetzwerk, neuer Dienst, kostenpflichtige Ressource oder Löschen von Bestandsdateien/-daten.

Diese Ergänzung ersetzt **nur den überholten 60-Sekunden-Medienvertrag** aus `private-audio-interface.md` und die entsprechende Langlaufgrenze in `private-audio.md`. Die übrigen dort dokumentierten Speicher-, CDN-, Prozess- und Gerätevorbehalte gelten weiter. Die beiden Ausgangsdokumente bleiben wie beauftragt unverändert.

## Befund und kleinste funktionsfähige Lösung

Bisher diente ein 60-Sekunden-Ticket zugleich als Medien-URL für alle späteren GET-/HEAD-/Range-Zugriffe. Ein Player konnte daher zunächst starten, aber beim Nachladen oder Suchen nach 60 Sekunden scheitern. Ein bloßes globales Verlängern dieser Ticket-TTL oder regelmäßiger Austausch der Player-URL wäre kein geeigneter Fix: Ersteres verwischt Eintritt und Wiedergabe, Letzteres kann Position und Pause zurücksetzen.

Neu sind Eintritt und Wiedergabe explizit getrennt:

1. `GET /api/private-audio/:id/ticket` benötigt wie bisher gültige aktive Community-Sitzung oder verifizierten Admin. Antwort: `{ url: "/api/private-audio/:id/playback?ticket=<opaque>", expiresAt }`. Das zufällige 256-Bit-Eintrittsticket gilt **höchstens 60 Sekunden**, kürzer bei früherem Sitzungsablauf. Es ist kein Medienlink.
2. `GET /api/private-audio/:id/playback?ticket=<opaque>` benötigt erneut die **gleiche aktuell gültige Berechtigung**. Die bloße Eintritts-URL genügt nicht. HEAD tauscht kein Ticket. Das Ticket ist Asset-gebunden, wird genau einmal verbraucht und kann auch bei parallelem Austausch nur eine Lease erzeugen. Der Endpunkt liefert JSON, keinen Redirect: `{ url: "/api/private-audio/:id?playback=<opaque>", expiresAt }`.
3. Die zufällige, nur im Serverprozess gespeicherte Playback-Lease hat eine feste absolute Lebensdauer von **höchstens zwei Stunden ab Austausch**, einschließlich Pause, Laden und Seek. Sie endet spätestens mit der ursprünglichen Community-/Admin-Session. Keine gleitende Verlängerung: GET, HEAD, Range und Client-Identitätschecks verändern die Deadline nicht. Die Maximallänge ist bewusst ein fester konservativer Wiedergabevertrag, keine Behauptung über die unbekannte tatsächliche Dauer aller Bestandsaudios.
4. Jeder Medien-GET, jedes HEAD und jede Range-Anforderung prüft weiter die **ursprüngliche** gespeicherte Berechtigung erneut. Für Community sind das Signatur, Ablauf, Logoutwiderruf, Datenbank-Mitgliedsidentität, Aktivstatus und Passwortfingerprint. Aktive private Assetzuordnung wird ebenfalls erneut gelesen. OAuth-Admin: Signatur/Ablauf/App-ID und aktuelle Adminrolle; Rauh-Admin: vorhandene Signatur-, Ablauf-, Rotations- und Logoutprüfung. Explizit mitgesendete andere Mitglieds-/Admin-Header dürfen die Lease nicht auf eine andere Sitzung umhängen.
5. Es wird ausschließlich die eine Berechtigung gespeichert, die den Eintritt wirklich autorisierte; keine daneben vorhandenen Fallback-Community-/OAuth-/Admin-Credentials. Eine später ungültige Community-Sitzung kann daher nicht über zufällig mitgespeicherte Admin-Credentials weiterlaufen. Nach asynchroner Autorisierung werden Ablaufgrenzen erneut geprüft.
6. Vor Ablauf bereits geöffnete Medienantworten werden zusätzlich durch einen Deadline-Abbruch auf die feste Lease-/Sessiongrenze begrenzt. Neue Requests nach Ablauf liefern 401 und öffnen keine Quelle. Direkter GET/HEAD mit gültigen Authheadern bleibt wie zuvor möglich und prüft ebenfalls live; ein einzelner offener Direktstream hat dieselbe Zweistunden-/Session-Obergrenze.

Eintrittstickets und Leases teilen eine Obergrenze von **5.000** Einträgen, verfallen zeitbasiert und liegen ausschließlich im Prozessspeicher. Parallel laufende Eintrittsanfragen umgehen die Grenze nicht. Keine Querywerte protokollieren: Auch eine Playback-URL ist ein kopierbarer Bearer-Verweis auf die gebundene Sitzung, keine öffentlich teilbare URL. Die Medienanfrage selbst darf ohne Authheader erfolgen, weil Browser-/Native-Medienplayer oft keine eigenen Authheader unterstützen; dies ist **keine anonyme Freigabe**: Der Server prüft in diesem Fall das im Prozess gebundene Originalcredential erneut, statt die Lease als autorisierenden Wahrheitswert zu behandeln.

Keine Ursprungs-URL, kein Tokenclaim und kein Sessiontoken wird anstelle der opaken Referenz ausgegeben. Quellen-/SSRF-/DNS-/Header-/Range-Schutz und nicht cachebare Antworten bleiben bestehen. Der Audio-Code verwendet weiterhin keinen schreibenden SDK-Authentifizierungsaufruf.

## Clientverhalten und Playerzustand

`prepareCommunityAudio()` prüft die aktive Community-Identität, holt ein frisches Eintrittsticket und tauscht es authentifiziert in eine validierte interne Playback-URL. Beide Antworten werden strikt nach Asset/Pfad/Queryformat und Ablaufgrenzen geprüft. Ein Logout oder Mitgliedwechsel während eines der Schritte verwirft das Ergebnis. Tickets und Leases werden nicht persistiert.

Während einer Wiedergabe bleiben **derselbe Player und dieselbe Playback-URL** erhalten. Es gibt keine periodische Ticketrotation, keine Neuerzeugung des Players bei Sekunde 60 und damit keinen automatischen Positions-/Seek-/Pausenreset. Der bestehende Play-Button pausiert denselben Track beim erneuten Antippen und setzt nach frischem Identitätscheck an derselben Stelle fort. Der Hook bietet außerdem einen begrenzten, sitzungsgeprüften `seek(seconds)`; dafür wurde keine Oberfläche/kein Design verändert. Neue Range-Anfragen durch den Player bleiben serverseitig geprüft.

Die ursprüngliche Client-Sitzung wird alle 15 Sekunden erneut geprüft, auch während einer Pause; Tokenwechsel, inaktives Mitglied und Prüfungsfehler stoppen den Player. Vor Fortsetzen und explizitem Seek erfolgt ebenfalls eine Prüfung. Logoutereignis, Hintergrund, Unmount, Medienfehler und Wiedergabeende entfernen den Player. Generationserkennung verhindert, dass verspätete Autorisierungen, alte Medienereignisse oder fehlgeschlagene alte Polls einen neueren Player starten/stoppen.

An der absoluten Lease-/Sessiongrenze stoppt der Client auch bereits gepufferte Wiedergabe durch Entfernen der Quelle. Es gibt bewusst **keine automatische Leaseverlängerung**. Nach dem sicheren Stopp ist ein neuer bewusster Play-Aufruf mit vollständiger Identitätsprüfung erforderlich; dieser ist ein neuer Wiedergabestart. Ein einzelner Track über zwei Stunden bzw. eine Pause über die verbleibende Leasezeit erhält dadurch keine unbegrenzte Fortsetzung. Fortschritt wird nicht dauerhaft gespeichert. Beim regulären Pausieren/Fortsetzen/Seek innerhalb der Lease bleibt er erhalten.

Die beiden öffentlichen Original-Free-Audios Mut/Selbstliebe, öffentlicher Hauptplayer, `app/admin.tsx`, die Community-Screens und ihr Design wurden nicht verändert. Für öffentliche Metadaten bleibt die ursprüngliche Audio-URL unverändert; sie benötigt keinen privaten Tickettausch.

## Lokale Prüfungen

Erfolgreich ausgeführt:

```text
pnpm exec vitest run --config vitest.security-media.config.ts
5 Dateien bestanden, 98/98 Tests bestanden
  security-media-bundle.test.ts   1
  security-media-client.test.ts  22
  security-media-player.test.ts  13
  security-media-routes.test.ts  35
  security-media-source.test.ts  27

pnpm exec tsc --noEmit --pretty false
bestanden, keine TypeScript-Fehler

git diff --check
bestanden

git diff --exit-code ae9493c2 -- app/admin.tsx 'app/(tabs)/index.tsx' \
  'app/(tabs)/community.tsx' app/community-premium.tsx server/private-audio-source.ts
bestanden, diese Dateien bytegleich zum Ausgangscheckpoint
```

Die neuen Fake-Clock-Tests führen die tatsächlichen Ticket-/Playback-/Medienhandler im Speicher aus, nicht bloß TTL-Hilfsfunktionen: GET, HEAD, Forward-/Backward-/Suffix-Ranges bei **75 Sekunden und 15 Minuten**, weiteres HEAD kurz vor der festen Grenze und Ablehnung genau an der Grenze, Eintrittsablauf bei 60 Sekunden, einmaliger/paralleler Eintritt, falsches Asset, Mitgliedwechsel, Logout, Deaktivierung, Passwortrotation, DB-Fehler, Sessionablauf nach 16 Minuten, kryptographisch signierter synthetischer OAuth-Admin mit Rollenentzug, gemischte Queries und Abbruch eines offen gehaltenen Mockstreams.

Client-/Hook-Tests nutzen Fake-Clock, einen kleinen deterministischen Hook-Harness und einen Fake-Web-Audioplayer: gleiche Quelle/Player und unveränderte Position bei Langlauf, Seek vor/zurück und im Pausenzustand, Fortsetzen ohne Tickettausch, Ablauf auch gepufferter/pausierter Wiedergabe, Sitzungswechsel/-fehler, Hintergrund/Unmount sowie späte Antworten/Fehler. Der Harness ist keine Browser-/React-Native-Abnahme. Die vorhandenen Source-Tests arbeiten nur mit temporären synthetischen Dateien sowie gemocktem DNS/HTTPS; keine echten Audio-/DB-/Netzwerkaufrufe. Die Bundleprüfung baut nur im Arbeitsspeicher, kein Releasebuild. Allgemeine Vite-CJS-Deprecation-Warnung bleibt eine Tooling-Warnung, kein fehlgeschlagener Test.

## Geänderte Dateien dieses Teilauftrags

- `server/private-audio.ts`
- `server/private-audio-auth.ts`
- `lib/community-audio.ts`
- `lib/use-community-audio.ts`
- `tests/security-media-routes.test.ts`
- `tests/security-media-client.test.ts`
- `tests/security-media-player.test.ts` (neu)
- `docs/security-review-20261201/audio-longrun-repair.md` (neu)

Andere im gemeinsam genutzten Working Tree gleichzeitig entstandene Dateien wurden von diesem Audio-Teilauftrag weder erstellt noch verändert oder entfernt. Keine weiteren Dateien sind Bestandteil dieses Patches.

## Echte verbleibende Grenzen

- **Alte CDN-Quellen bleiben öffentlich**, bis ein gesondert freigegebener Ursprungs-/Speichernachlauf sie schützt oder abschaltet. Der Proxy kann alte Links, Bundles, Source-Maps und bereits heruntergeladene Bytes nicht widerrufen. Keine CDN-Objekte verändert oder gelöscht.
- **Private Originaldateien/persistenter Speicher** sind hier nicht bereitgestellt, migriert oder konfiguriert. Der bestehende lokale Adapter bleibt unverändert; eine Sandboxdatei ist keine persistente Produktionslösung. Keine kostenpflichtige Ressource angelegt.
- **Physische iOS-/Android-Geräte, Safari und echtes Netzwerkplayback** bleiben gesondert abzunehmen. Die Server-Requests nach 60 Sekunden sind nun lokal belegt; das ersetzt keine echte Geräte-/Codec-/Puffer-/Seek-Abnahme. Hintergrund beendet Playback weiterhin absichtlich.
- **Prozesslokale Grants und Widerrufe:** Neustart beendet Links; Mehrinstanzbetrieb benötigt bestätigtes Routing bzw. einen gemeinsamen begrenzten Store. Beides wurde nicht eingerichtet.
- **Sperrung während eines bereits offenen Streams:** Vor jeder neuen Anfrage wird neu autorisiert. Ein bereits offener Stream wird nicht bei jedem Byte gegen die DB geprüft; Sperrung/Passwortänderung stoppt regulären Client beim nächsten 15-Sekunden-Check (plus dessen Netzwerklaufzeit), lokale Logoutereignisse sofort. Der absolute Deadline-Abbruch ist serverseitig implementiert; ein manipulierter Client kann bereits ausgelieferte Bytes behalten. Bei suspendierter JS-Laufzeit sind lokale Timer keine DRM-Garantie.
- **OAuth-Admin-Logout:** Der bestehende allgemeine OAuth-Vertrag besitzt keinen gemeinsamen serverseitigen Logoutwiderruf. Die Lease erfindet diesen nicht; sie prüft Rolle/Signatur/Ablauf und ist nun ebenfalls auf maximal zwei Stunden bzw. JWT-Ablauf begrenzt. Community-/Rauh-Admin-Widerruf wird bei neuen Anfragen erneut geprüft.
- **Kein Live-Sicherheitsnachweis/keine Veröffentlichung:** Aktive Render-/CDN-/DB-Konfiguration und echte Nutzung wurden weder geprüft noch verändert. Dieser lokale Reparaturstand ist nicht automatisch in Produktion wirksam.
