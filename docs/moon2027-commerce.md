# Ritual-Commerce 2027 – unveröffentlichte Vorschau

## Quelle und Datenfluss

`data/moon-calendar-2027.json` bleibt die unveränderte kanonische Quelle. `data/ritual-commerce-2027.ts` liest `mond[].passendes_set` und `mond[].dazu_passt` direkt ein und dedupliziert nach dem **exakten Namen**. Name, `inhalt` und `link` werden wortgetreu übernommen; die abweichend formulierten Materiallisten aus `im_set_enthalten` ersetzen den gelieferten Setinhalt nicht.

Der Katalog enthält fünf Sets und zehn Zusatzprodukte. Gleichnamige Einträge mit unterschiedlichen Links oder Setinhalten werden abgelehnt, ebenso mehrere Namen für dasselbe Produktziel. Zulässig sind nur HTTPS-Produktziele der gelieferten Domain ohne Zugangsdaten, zusätzliche Ports, Suchparameter oder Fragmente. Setnamen ohne eines der fünf gelieferten Bilder werden nicht ergänzt. Der Katalog enthält keine Preise, alten Bild-URLs oder Werbe-/Knappheitstexte.

Produkt-URL-Literale werden nicht in TSX oder einer zweiten URL-Tabelle hinterlegt. Alle Aktionen verwenden `lib/seelen-links.openExternal`; die bestehende Zielvalidierung bleibt damit zusätzlich aktiv. Ein Shop-Fallback ist nicht Bestandteil dieser Dateien und wird vom Parent betreut. Es werden keine alten Shoprouten geöffnet oder reaktiviert.

## Komponentenvertrag

```tsx
import { RitualRecommendations, RitualSetCatalog } from '@/components/ritual-commerce';

<RitualRecommendations
  setName={event.passendes_set?.name}
  accessoryName={event.dazu_passt?.name}
/>

<RitualRecommendations legacyRitualId={existingYearCircleRitual.id} />

<RitualSetCatalog />
```

`RitualRecommendations(props: { setName?: string; accessoryName?: string; legacyRitualId?: string })` zeigt zuerst „Passendes Set“ mit Originalfoto, exaktem Namen, exaktem Inhalt und dem Button „Zum Set“. Darunter folgt „Dazu passt“ mit dem exakten Zusatzproduktnamen als zugänglichem Link. Es werden keine Zusatzproduktbilder erfunden. Fehlen beide Produktnamen und die Bestands-ID, gibt die Komponente `null` zurück; Viertelimpulse erhalten somit keinen Commerce-Anhang.

Unbekannte oder bloß ähnlich geschriebene Produktnamen werden nicht unscharf aufgelöst. Ein ausdrücklich übergebener unbekannter Setname fällt nicht stillschweigend auf eine alte Empfehlung zurück. Eine nicht belegte `legacyRitualId` zeigt dagegen ausdrücklich: „Für dieses Jahreskreis-Ritual ist keine belegte Setzuordnung vorhanden.“

`RitualSetCatalog()` zeigt alle fünf Sets unmittelbar, mit denselben Fotos, Namen, Inhalten und Aktionen. Ein umbrechendes Layout verhindert feste Desktopbreiten auf dem Handy. Farben, Cormorant-/Jost-Typografie und Button stammen aus `components/seelen-design`. Alle Fotos haben `contentFit="contain"`; es wird kein Bildinhalt beschnitten. Zusatzproduktlinks haben Linkrolle, verständliche Beschriftung und mindestens 48 Punkte hohe Berührungsflächen; die Setaktion verwendet den bestehenden semantischen Button.

`ritualSets2027` ist aus dem Datenmodul sowie aus der Komponente exportiert. Weitere reine Datenexporte: `ritualAccessories2027`, `ritualSetImageFiles2027`, `createRitualCommerceCatalog`, `getRitualSet2027`, `getRitualAccessory2027`, `getLegacyRitualSet2027`, `resolveRitualRecommendations2027` und `missingLegacyRitualSetAssignments2027`. Datenexporte sind ohne React Native, JPG-Importe oder Netzwerk im Node-Test nutzbar.

## Belegte Jahreskreis-Zuordnungen

Die Zuordnung beruht ausschließlich auf den vorhandenen `RITUALE_2026`-Einträgen mit Kategorie `Jahreskreis` und ihren expliziten `RITUAL_SET_ASSIGNMENTS` in der nur gelesenen Datei `data/ritual-sets.ts`. Vom Bestandskatalog wird allein der Name der belegten Set-ID zum neuen JSON-Katalog aufgelöst; alte Preise, Inhaltstexte und Produktlinks werden nicht weiterverwendet. Der bisherige `getRitualSetForRitual`-Komplett-Fallback wird ausdrücklich **nicht** aufgerufen.

| Fest | Belegte alte Ritual-ID | Set aus dem neuen JSON-Katalog |
| --- | --- | --- |
| Imbolc | `feb-1` | Komplett-Ritual-Set |
| Ostara | `mar-3` | Komplett-Ritual-Set |
| Walpurgisnacht | `apr-3` | Komplett-Ritual-Set |
| Beltane | `mai-1` | Komplett-Ritual-Set |
| Litha | `jun-2` | Manifestations-Set |
| Lughnasadh | `aug-1` | Manifestations-Set |
| Mabon | `sep-1` | Manifestations-Set |
| Samhain | `okt-2` | Schutz-Ritual-Set |
| Yule | `dez-1` | Komplett-Ritual-Set |

Alle neun Jahreskreisfeste haben eine belegte Zuordnung; `missingLegacyRitualSetAssignments2027` ist leer. Für Jahreskreisfeste sind im JSON keine Zusatzprodukte geliefert. Daher wird dort nur das belegte Set angezeigt und kein „Dazu passt“ erfunden.

## Originalbilder

Die fünf Dateien aus `/home/ubuntu/moon-2027-input/Sets/` wurden mit identischen Dateinamen und unveränderten Originalbytes nach `assets/images/sets-2027/` kopiert. Keine Datei wurde gelöscht, komprimiert, zugeschnitten oder nachgeneriert. Alle Bilder sind gelieferte JPEGs mit 900 × 900 Pixeln. Die isolierten Tests prüfen Dateimenge und feste SHA-256-Originalprüfsummen; der ursprüngliche Eingabeordner ist zum späteren Testen nicht erforderlich.

| Datei | SHA-256 |
| --- | --- |
| `Klarheit & Ruhe Set.jpg` | `852efe07d9b3f9381e7785d10ac6e18e49e84b303413b3f1b311b477d0a66e06` |
| `Komplett-Ritual-Set.jpg` | `bc5c55294262c2e9b5d90edad1b3aa23bb3353b143fb644812f1b5fef3d08b02` |
| `Manifestations-Set.jpg` | `4646f8b0c51a6a56d29a5943bd45bc9535f72a5ffdf9afe5acf57770448f8fa7` |
| `Schutz-Ritual-Set.jpg` | `5899eef16db3b2a6da91caa6e678df62f73080b8ac4c8ebb5d810ffa021f2c98` |
| `Selbstliebe-Set.jpg` | `8474327ef134b212059e35e9e82e0f1d7c83590e8f02fca8e768ad5886a8f4ce` |

## Tests und Abgrenzung

`tests/moon2027-commerce.test.ts` prüft in Node die Rohdatenauflösung für alle 25 Neu-/Vollmondrituale, die fünf Sets und zehn Zusatzprodukte, leere Viertelimpulse, Konflikterkennung, erlaubte Zielstruktur, unbekannte Namen/IDs, alle neun belegten Jahreskreis-Zuordnungen, Originalbytes und die neue Komponentenstruktur. Der Test lädt keine Expo-/React-Native-Komponente zur Laufzeit, sondern prüft deren Quelltextvertrag. Er verändert keine Kalender-, Navigations-, Server- oder Datenbanktests.

Vorgesehener isolierter Aufruf nach Bereitstellung der gemeinsamen Konfiguration durch den Kalenderagenten:

```sh
pnpm exec vitest run --config vitest.moon2027.config.ts tests/moon2027-commerce.test.ts
```

**Lokaler Teststand:** 43 von 43 Commerce-Tests bestanden (Vitest 2.1.9, Node-Umgebung). Da `vitest.moon2027.config.ts` zum Prüfzeitpunkt noch nicht vorlag, erfolgte der Lauf über `vitest/node.startVitest` mit `vitest.redesign.config.ts` als Basis, ausschließlich auf `tests/moon2027-commerce.test.ts` überschriebenem `include` und `watch: false`. Es wurde keine andere Konfigurationsdatei angelegt oder verändert.

`tsc --noEmit --pretty false` lief anschließend ohne Diagnosen durch. Die Bildprüfsummen, Katalog-/Linkauflösung und Komponentenverträge sind damit offline geprüft; eine gerenderte Sichtprüfung ist ausdrücklich nicht Bestandteil dieses Teilauftrags.

Browser-/Expo-Export-Abschluss und die Einbindung auf Lara-/Ritualseiten liegen beim Parent bzw. Kalenderagenten. Aus diesem Teilauftrag erfolgen keine Netzwerk-, Datenbank-, Login-, Versand-, Commit-, Push- oder Deploy-Aktionen und keine kostenpflichtigen Aufrufe. Produktlinks wurden absichtlich nicht im Netzwerk geöffnet; ihre exakte Übereinstimmung mit den gelieferten Daten wird offline getestet.
