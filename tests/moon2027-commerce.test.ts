import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { URL } from 'node:url';
import { describe, expect, it } from 'vitest';

import raw from '../data/moon-calendar-2027.json';
import { RITUALE_2026 } from '../data/rituale-kalender';
import { RITUAL_SET_ASSIGNMENTS, RITUAL_SETS } from '../data/ritual-sets';
import {
  createRitualCommerceCatalog,
  getLegacyRitualSet2027,
  getRitualAccessory2027,
  getRitualSet2027,
  missingLegacyRitualSetAssignments2027,
  resolveRitualRecommendations2027,
  ritualAccessories2027,
  ritualSetImageFiles2027,
  ritualSets2027,
} from '../data/ritual-commerce-2027';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const component = read('components/ritual-commerce.tsx');
const catalogSource = read('data/ritual-commerce-2027.ts');
const fullRituals = raw.mond.filter(event => event.passendes_set);

// SHA-256 der fünf unveränderten, gelieferten JPG-Dateien (900 × 900).
const originalHashes: Record<string, string> = {
  'Klarheit & Ruhe Set.jpg': '852efe07d9b3f9381e7785d10ac6e18e49e84b303413b3f1b311b477d0a66e06',
  'Komplett-Ritual-Set.jpg': 'bc5c55294262c2e9b5d90edad1b3aa23bb3353b143fb644812f1b5fef3d08b02',
  'Manifestations-Set.jpg': '4646f8b0c51a6a56d29a5943bd45bc9535f72a5ffdf9afe5acf57770448f8fa7',
  'Schutz-Ritual-Set.jpg': '5899eef16db3b2a6da91caa6e678df62f73080b8ac4c8ebb5d810ffa021f2c98',
  'Selbstliebe-Set.jpg': '8474327ef134b212059e35e9e82e0f1d7c83590e8f02fca8e768ad5886a8f4ce',
};

describe('2027-Commerce: JSON ist kanonisch', () => {
  it('dedupliziert exakt fünf Sets und zehn Zusatzprodukte ohne Preisfelder', () => {
    expect(ritualSets2027).toHaveLength(5);
    expect(ritualAccessories2027).toHaveLength(10);
    expect(new Set(ritualSets2027.map(set => set.name)).size).toBe(5);
    expect(new Set(ritualSets2027.map(set => set.link)).size).toBe(5);
    expect(ritualSets2027.map(({ imageFile, ...product }) => product)).toEqual(
      [...new Map(fullRituals.map(event => [event.passendes_set!.name, event.passendes_set!])).values()],
    );
    for (const set of ritualSets2027) {
      expect(Object.keys(set).sort()).toEqual(['imageFile', 'inhalt', 'link', 'name']);
      expect(Object.isFrozen(set)).toBe(true);
    }
    expect(Object.isFrozen(ritualSets2027)).toBe(true);
    expect(ritualAccessories2027).toEqual(
      [...new Map(fullRituals.map(event => [event.dazu_passt!.name, event.dazu_passt!])).values()],
    );
  });

  it.each(fullRituals)('löst exakte Namen, Inhalte und beide Ziele für $datum auf', event => {
    const sourceSet = event.passendes_set!;
    const sourceAccessory = event.dazu_passt!;
    const result = resolveRitualRecommendations2027({
      setName: sourceSet.name,
      accessoryName: sourceAccessory.name,
    });
    expect(result.set).toMatchObject(sourceSet);
    expect(result.accessory).toEqual(sourceAccessory);
    expect(result.missingLegacyAssignment).toBe(false);
  });

  it('hängt an Viertelimpulse ohne Produktfelder nichts an', () => {
    const quarters = raw.mond.filter(event => event.phase.includes('Viertel'));
    expect(quarters).toHaveLength(24);
    for (const event of quarters) {
      expect(event.passendes_set).toBeUndefined();
      expect(event.dazu_passt).toBeUndefined();
      expect(resolveRitualRecommendations2027({})).toEqual({
        set: undefined, accessory: undefined, missingLegacyAssignment: false,
      });
    }
    expect(component).toContain('if (!set && !accessory && !missingLegacyAssignment) return null');
  });

  it('erfindet für unbekannte, leere oder nur ähnliche Namen keine Produkte', () => {
    expect(getRitualSet2027()).toBeUndefined();
    expect(getRitualSet2027('')).toBeUndefined();
    expect(getRitualSet2027('Manifestations Set')).toBeUndefined();
    expect(getRitualAccessory2027('Sonnen-Stein')).toBeUndefined();
    expect(getRitualAccessory2027()).toBeUndefined();
    expect(resolveRitualRecommendations2027({ setName: 'nicht geliefert', legacyRitualId: 'feb-1' }).set).toBeUndefined();
  });

  it('führt gleiche Dubletten zusammen und lehnt Namenskonflikte ab', () => {
    const example = fullRituals[0];
    expect(createRitualCommerceCatalog([example, example]).sets).toHaveLength(1);
    expect(createRitualCommerceCatalog([example, example]).accessories).toHaveLength(1);
    expect(() => createRitualCommerceCatalog([example, {
      passendes_set: { ...example.passendes_set!, link: fullRituals.find(event => event.passendes_set!.name !== example.passendes_set!.name)!.passendes_set!.link },
    }])).toThrow(/Namenskonflikt/);
    expect(() => createRitualCommerceCatalog([example, {
      passendes_set: { ...example.passendes_set!, inhalt: 'Abweichender Inhalt' },
    }])).toThrow(/Namenskonflikt/);
    expect(() => createRitualCommerceCatalog([example, {
      dazu_passt: { ...example.dazu_passt!, link: fullRituals.find(event => event.dazu_passt!.name !== example.dazu_passt!.name)!.dazu_passt!.link },
    }])).toThrow(/Namenskonflikt/);
    expect(() => createRitualCommerceCatalog([example, {
      dazu_passt: { ...example.dazu_passt!, name: 'Anderer Produktname' },
    }])).toThrow(/Mehrere Produktnamen/);
    expect(() => createRitualCommerceCatalog([{
      passendes_set: { ...example.passendes_set!, name: 'Nicht geliefertes Set' },
    }])).toThrow(/Kein geliefertes Setbild/);
    expect(() => createRitualCommerceCatalog([{
      passendes_set: { ...example.passendes_set!, inhalt: '' },
    }])).toThrow(/Setinhalt fehlt/);
  });

  it('akzeptiert ausschließlich freigegebene HTTPS-Produktziele ohne Weiterleitungsparameter', () => {
    const example = fullRituals[0].passendes_set!;
    for (const link of [
      'http://dieseelenplanerin.de/produkt/test',
      'https://fremd.example/produkt/test',
      'https://dieseelenplanerin.de/shop',
      `${example.link}?redirect=https://fremd.example`,
      `${example.link}#anderes-ziel`,
      'https://user@dieseelenplanerin.de/produkt/test',
      'https://dieseelenplanerin.de:444/produkt/test',
    ]) {
      expect(() => createRitualCommerceCatalog([{ passendes_set: { ...example, link } }])).toThrow();
    }
    expect(() => createRitualCommerceCatalog([{ dazu_passt: { name: '', link: example.link } }])).toThrow();
  });
});

describe('2027-Commerce: nur belegte Jahreskreis-Zuordnungen', () => {
  const expectedMappings = [
    ['feb-1', 'Komplett-Ritual-Set'],
    ['mar-3', 'Komplett-Ritual-Set'],
    ['apr-3', 'Komplett-Ritual-Set'],
    ['mai-1', 'Komplett-Ritual-Set'],
    ['jun-2', 'Manifestations-Set'],
    ['aug-1', 'Manifestations-Set'],
    ['sep-1', 'Manifestations-Set'],
    ['okt-2', 'Schutz-Ritual-Set'],
    ['dez-1', 'Komplett-Ritual-Set'],
  ];

  it.each(expectedMappings)('übernimmt %s ausschließlich anhand der Bestandsbelege', (id, name) => {
    expect(RITUALE_2026.find(ritual => ritual.id === id)?.kategorie).toBe('Jahreskreis');
    const oldSet = RITUAL_SETS.find(set => set.id === RITUAL_SET_ASSIGNMENTS[id]);
    expect(oldSet?.name).toBe(name);
    expect(getLegacyRitualSet2027(id)).toBe(getRitualSet2027(name));
    expect(resolveRitualRecommendations2027({ legacyRitualId: id }).accessory).toBeUndefined();
  });

  it('hat keine fehlenden Bestandszuordnungen und erfindet keinen Komplett-Fallback', () => {
    expect(RITUALE_2026.filter(ritual => ritual.kategorie === 'Jahreskreis')).toHaveLength(9);
    expect(missingLegacyRitualSetAssignments2027).toEqual([]);
    for (const id of [undefined, '', 'nicht-vorhanden', 'feb-2', 'constructor', '__proto__']) {
      expect(getLegacyRitualSet2027(id)).toBeUndefined();
    }
    expect(resolveRitualRecommendations2027({ legacyRitualId: 'nicht-vorhanden' }).missingLegacyAssignment).toBe(true);
    expect(component).toContain('Für dieses Jahreskreis-Ritual ist keine belegte Setzuordnung vorhanden.');
  });
});

describe('2027-Commerce: Originalassets und Darstellungsvertrag', () => {
  it('liefert genau fünf lokale JPGs in unveränderten Originalbytes', () => {
    const directory = new URL('../assets/images/sets-2027/', import.meta.url);
    expect(readdirSync(directory).sort()).toEqual([...ritualSetImageFiles2027].sort());
    for (const file of ritualSetImageFiles2027) {
      const bytes = readFileSync(new URL(file, directory));
      expect(createHash('sha256').update(bytes).digest('hex')).toBe(originalHashes[file]);
      expect(component).toContain(`require('@/assets/images/sets-2027/${file}')`);
    }
    expect(ritualSets2027.every(set => ritualSetImageFiles2027.some(file => file === set.imageFile))).toBe(true);
  });

  it('exportiert beide vereinbarten Komponenten und zeigt den gesamten Katalog direkt', () => {
    expect(component).toContain('export function RitualRecommendations(props: {');
    expect(component).toContain('setName?: string;');
    expect(component).toContain('accessoryName?: string;');
    expect(component).toContain('legacyRitualId?: string;');
    expect(component).toContain('export function RitualSetCatalog()');
    expect(component).toContain('ritualSets2027.map(set =>');
    expect(component).toContain('<RitualSetOffer set={set} />');
    expect(component).toContain('export { ritualSets2027 }');
    expect(component).toContain('contentFit="contain"');
    expect(component).not.toContain('contentFit="cover"');
    expect(component).toContain('{set.inhalt}');
    expect(component).toContain('flexWrap: \'wrap\'');
    expect(component).toContain("maxWidth: '100%'");
  });

  it('verwendet vorhandenes Design und den zentralen externen Linkhelfer ohne Produktliteral-Dubletten', () => {
    expect(component).toContain("from '@/components/seelen-design'");
    expect(component).toContain('<Heading');
    expect(component).toContain('<Copy>');
    expect(component).toContain('title="Zum Set"');
    expect(component).toContain('<Label>Passendes Set</Label>');
    expect(component).toContain('<Label>Dazu passt</Label>');
    expect(component).toContain("from '@/lib/seelen-links'");
    expect(component).toContain('openExternal(set.link)');
    expect(component).toContain('openExternal(accessory.link)');
    expect(component).toContain('accessibilityRole="link"');
    expect(component).toContain('accessibilityLabel={accessory.name}');
    expect(component).toContain('accessibilityLabel={set.name}');
    expect(component).toContain('minHeight: 48');
    expect(component).not.toMatch(/https?:\/\/|Linking\.|window\.open|router\.|price|Preis|Knappheit|ausverkauft|nur noch|#[0-9a-fA-F]{3,8}\b/);
    expect(catalogSource).not.toMatch(/https?:\/\/|priceLabel|imageUrl|\.price\b/);
    const accessorySection = component.slice(component.indexOf('{accessory && ('), component.indexOf('/** Alle fünf'));
    expect(accessorySection).not.toContain('<Image');
    expect(component).not.toContain('ritual-shop');
  });
});
