import moonCalendar2027 from './moon-calendar-2027.json';
import { RITUALE_2026 } from './rituale-kalender';
import { RITUAL_SET_ASSIGNMENTS, RITUAL_SETS } from './ritual-sets';

export interface RitualCommerceProduct {
  readonly name: string;
  readonly link: string;
}

export interface RitualCommerceSet extends RitualCommerceProduct {
  /** Unveränderter Inhaltstext aus passendes_set.inhalt, keine Material-Neudeutung. */
  readonly inhalt: string;
  readonly imageFile: string;
}

export interface RitualCommerceSourceEvent {
  readonly passendes_set?: RitualCommerceProduct & { readonly inhalt: string };
  readonly dazu_passt?: RitualCommerceProduct;
}

export interface RitualRecommendationProps {
  setName?: string;
  accessoryName?: string;
  legacyRitualId?: string;
}

export const ritualSetImageFiles2027 = Object.freeze([
  'Schutz-Ritual-Set.jpg',
  'Selbstliebe-Set.jpg',
  'Klarheit & Ruhe Set.jpg',
  'Manifestations-Set.jpg',
  'Komplett-Ritual-Set.jpg',
] as const);

/**
 * Alle Produktnamen, Inhaltstexte und Ziele kommen ausschließlich aus dem JSON.
 * Exakte Dubletten werden zusammengeführt, widersprüchliche Angaben abgelehnt.
 * Die Funktion bleibt ohne React Native, Bild-Imports und Netzwerk isoliert testbar.
 */
export function createRitualCommerceCatalog(events: readonly RitualCommerceSourceEvent[]) {
  const sets = new Map<string, RitualCommerceSet>();
  const accessories = new Map<string, RitualCommerceProduct>();
  const productsByName = new Map<string, RitualCommerceProduct>();
  const namesByLink = new Map<string, string>();

  function validateProduct(product: RitualCommerceProduct) {
    if (!product.name.trim() || !product.link.trim()) {
      throw new Error('Produktname und Produktlink dürfen nicht leer sein.');
    }
    const url = new URL(product.link);
    if (
      url.protocol !== 'https:' || url.hostname !== 'dieseelenplanerin.de' ||
      url.username || url.password || url.port || url.search || url.hash ||
      !url.pathname.startsWith('/produkt/') || url.pathname === '/produkt/'
    ) {
      throw new Error(`Nicht freigegebenes Produktziel: ${product.name}`);
    }
    const existing = productsByName.get(product.name);
    if (existing && existing.link !== product.link) {
      throw new Error(`Namenskonflikt beim Produktlink: ${product.name}`);
    }
    const existingName = namesByLink.get(product.link);
    if (existingName && existingName !== product.name) {
      throw new Error(`Mehrere Produktnamen für dasselbe Ziel: ${existingName}, ${product.name}`);
    }
    productsByName.set(product.name, product);
    namesByLink.set(product.link, product.name);
  }

  for (const event of events) {
    if (event.passendes_set) {
      const product = event.passendes_set;
      validateProduct(product);
      if (!product.inhalt.trim()) throw new Error(`Setinhalt fehlt: ${product.name}`);
      const existing = sets.get(product.name);
      if (existing && existing.inhalt !== product.inhalt) {
        throw new Error(`Namenskonflikt beim Setinhalt: ${product.name}`);
      }
      const imageFile = `${product.name}.jpg`;
      if (!ritualSetImageFiles2027.some(file => file === imageFile)) {
        throw new Error(`Kein geliefertes Setbild: ${product.name}`);
      }
      if (!existing) {
        sets.set(product.name, Object.freeze({
          name: product.name,
          inhalt: product.inhalt,
          link: product.link,
          imageFile,
        }));
      }
    }
    if (event.dazu_passt) {
      validateProduct(event.dazu_passt);
      if (!accessories.has(event.dazu_passt.name)) {
        accessories.set(event.dazu_passt.name, Object.freeze({
          name: event.dazu_passt.name,
          link: event.dazu_passt.link,
        }));
      }
    }
  }

  return Object.freeze({
    sets: Object.freeze([...sets.values()]),
    accessories: Object.freeze([...accessories.values()]),
  });
}

const catalog = createRitualCommerceCatalog(moonCalendar2027.mond);
if (catalog.sets.length !== ritualSetImageFiles2027.length) {
  throw new Error('Der 2027-Katalog muss genau die fünf gelieferten Sets enthalten.');
}

export const ritualSets2027 = catalog.sets;
export const ritualAccessories2027 = catalog.accessories;

const setsByName = new Map(ritualSets2027.map(set => [set.name, set]));
const accessoriesByName = new Map(ritualAccessories2027.map(product => [product.name, product]));

export function getRitualSet2027(name?: string): RitualCommerceSet | undefined {
  return name === undefined ? undefined : setsByName.get(name);
}

export function getRitualAccessory2027(name?: string): RitualCommerceProduct | undefined {
  return name === undefined ? undefined : accessoriesByName.get(name);
}

/**
 * Nur belegte Jahreskreis-IDs der alten RITUALE_2026 sind zulässig.
 * Bewusst NICHT getRitualSetForRitual verwenden: dessen Komplett-Fallback
 * würde für unbekannte IDs eine neue, unbelegte Empfehlung erzeugen.
 * Alte Preise, Texte, Bild-URLs und Produktlinks werden nicht übernommen.
 */
export function getLegacyRitualSet2027(legacyRitualId?: string): RitualCommerceSet | undefined {
  if (!legacyRitualId || !RITUALE_2026.some(ritual =>
    ritual.id === legacyRitualId && ritual.kategorie === 'Jahreskreis')) return undefined;
  const setId = Object.prototype.hasOwnProperty.call(RITUAL_SET_ASSIGNMENTS, legacyRitualId)
    ? RITUAL_SET_ASSIGNMENTS[legacyRitualId]
    : undefined;
  if (!setId) return undefined;
  const legacySet = RITUAL_SETS.find(set => set.id === setId);
  return legacySet ? getRitualSet2027(legacySet.name) : undefined;
}

export const missingLegacyRitualSetAssignments2027 = Object.freeze(
  RITUALE_2026.filter(ritual => ritual.kategorie === 'Jahreskreis' && !getLegacyRitualSet2027(ritual.id))
    .map(ritual => Object.freeze({ legacyRitualId: ritual.id, title: ritual.titel })),
);

export function resolveRitualRecommendations2027({
  setName, accessoryName, legacyRitualId,
}: RitualRecommendationProps) {
  // Ein ausdrücklich übergebener, aber unbekannter Name wird nicht durch Altbestand ersetzt.
  const set = setName !== undefined ? getRitualSet2027(setName) : getLegacyRitualSet2027(legacyRitualId);
  const accessory = getRitualAccessory2027(accessoryName);
  const missingLegacyAssignment = !!legacyRitualId && setName === undefined && !set;
  return { set, accessory, missingLegacyAssignment };
}
