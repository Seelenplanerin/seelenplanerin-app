import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { RITUALE_2026, type Ritual } from '../data/rituale-kalender';
import { CALENDAR_ENTRIES_2027, berlinDateKey, berlinDateTime } from '../lib/moon-calendar-2027';
import {
  getAvailableRitualScopes, getDefaultRitualScope, getOriginalRituals, getRitualCategories,
  matchesCalendarRitual, parseOriginalRitualDate,
} from '../lib/ritual-library';

const NOW = new Date('2026-12-04T13:00:00Z');
const TODAY = berlinDateKey(NOW);
const ids = (rituals: readonly Ritual[]) => rituals.map(ritual => ritual.id);
// Test fixtures only: never add an undated ritual to the original application data.
const fixture = (datum: string, id = datum): Ritual => ({ ...RITUALE_2026[0], id, datum });
const screen = () => readFileSync('app/(tabs)/rituale.tsx', 'utf8');

describe('Originaldatumswerte: explizit zeitlos, gültig datiert oder ungültig', () => {
  it.each(['immer', ' Immer ', 'IMMER', 'zeitlos', 'jederzeit', '', '  '])('recognizes explicit timeless marker %j', value => {
    expect(parseOriginalRitualDate(value)).toEqual({ kind: 'timeless' });
  });
  it.each([
    ['9.12.2026', '2026-12-09'], ['09.12.2026', '2026-12-09'],
    ['2026-12-09', '2026-12-09'], ['29.2.2028', '2028-02-29'],
  ])('normalizes %s without host date parsing', (value, key) => {
    expect(parseOriginalRitualDate(value)).toEqual({ kind: 'dated', key });
  });
  it.each(['29.2.2026', '31.11.2026', '0.12.2026', '32.12.2026', '4.13.2026', '2026-02-29', '2026-2-09', 'morgen', 'unbekannt', '1.2.26', '1.1.0000'])('never treats invalid %s as timeless or rolls it forward', value => {
    expect(parseOriginalRitualDate(value)).toEqual({ kind: 'invalid' });
  });
  it('checks every actual source date and preserves the exact original source bytes', () => {
    expect(RITUALE_2026).toHaveLength(51);
    expect(RITUALE_2026.every(ritual => parseOriginalRitualDate(ritual.datum).kind === 'dated')).toBe(true);
    expect(createHash('sha256').update(readFileSync('data/rituale-kalender.ts')).digest('hex')).toBe('b321e7ebf0d9ba7bb9c06031e494122d60a9521cb5fe7f1dcbf01a0d369becd5');
  });
});

describe('Ritualbibliothek am 04.12.2026', () => {
  it('defaults to Berlin current year and shows all four remaining originals in calendar order', () => {
    expect(TODAY).toBe('2026-12-04');
    expect(getDefaultRitualScope(NOW)).toBe('2026');
    expect(getAvailableRitualScopes(NOW)).toEqual(['2026', '2027', 'zeitlos']);
    expect(ids(getOriginalRituals('2026', TODAY))).toEqual(['dez-3', 'dez-1', 'dez-2', 'dez-4']);
  });
  it('retains exact original title, summary and object identity, with no copying or rewording', () => {
    const snapshot = JSON.stringify(RITUALE_2026);
    const originals = getOriginalRituals('2026', TODAY);
    expect(originals.map(ritual => [ritual.titel, ritual.kurz])).toEqual([
      ['Neumond-Neujahrsvorbereitung', 'Bereite dich mit dem letzten Neumond des Jahres auf 2027 vor.'],
      ['Yule – Wintersonnenwende', 'Feiere die Wiedergeburt des Lichts in der längsten Nacht des Jahres.'],
      ['Super-Vollmond Jahresabschluss', 'Super-Vollmond: Schließe das Jahr mit einem kraftvollen Loslassritual ab.'],
      ['Salzbad zur Jahresreinigung', 'Reinige dich energetisch zum Jahresende und starte frisch ins neue Jahr.'],
    ]);
    for (const ritual of originals) expect(ritual).toBe(RITUALE_2026.find(original => original.id === ritual.id));
    expect(JSON.stringify(RITUALE_2026)).toBe(snapshot);
  });
  it('keeps only the three already editorially approved generic originals timeless, not entire categories', () => {
    expect(ids(getOriginalRituals('zeitlos', TODAY))).toEqual(['mar-4', 'apr-2', 'mai-5']);
    const approved = readFileSync('lib/moon-ritual.ts', 'utf8');
    for (const id of ['mar-4', 'apr-2', 'mai-5']) {
      expect(approved).toContain(`"${id}"`);
      expect(ids(getOriginalRituals('2026', TODAY))).not.toContain(id);
      expect(getOriginalRituals('zeitlos', TODAY).find(ritual => ritual.id === id)).toBe(RITUALE_2026.find(ritual => ritual.id === id));
    }
    for (const id of ['nov-1', 'nov-3', 'nov-5', 'jul-1', 'jun-3', 'sep-3', 'feb-2']) {
      expect(ids(getOriginalRituals('2026', TODAY, { onlyUpcoming: false }))).not.toContain(id);
      expect(ids(getOriginalRituals('zeitlos', TODAY))).not.toContain(id);
    }
  });
  it('offers only categories present in this scope, not the 2027-only quarter category', () => {
    expect(getRitualCategories('2026', TODAY)).toEqual(['Alle', 'Neumond', 'Vollmond', 'Jahreskreis', 'Reinigung']);
    expect(getRitualCategories('2027', TODAY)).toEqual(['Alle', 'Neumond', 'Vollmond', 'Viertelimpulse', 'Jahreskreis']);
    expect(getRitualCategories('zeitlos', TODAY)).toEqual(['Alle', 'Neumond', 'Morgen', 'Meditation']);
    expect(ids(getOriginalRituals('zeitlos', TODAY, { category: 'Morgen', search: ' KLARHEIT ' }))).toEqual(['mar-4']);
    expect(ids(getOriginalRituals('zeitlos', TODAY, { category: 'Meditation', search: 'Bäume' }))).toEqual(['mai-5']);
    expect(ids(getOriginalRituals('2026', TODAY, { category: 'Reinigung' }))).toEqual(['dez-4']);
    expect(ids(getOriginalRituals('2026', TODAY, { category: 'Vollmond' }))).toEqual(['dez-2']);
  });
  it('searches exact titles, summaries, categories and dates, trimming whitespace and ignoring case', () => {
    for (const search of ['  YULE  ', 'längsten Nacht', '21.12.2026', '2026-12-21', 'Jahreskreis']) {
      expect(ids(getOriginalRituals('2026', TODAY, { search }))).toEqual(['dez-1']);
    }
    expect(ids(getOriginalRituals('2026', TODAY, { search: 'frisch', category: 'Reinigung' }))).toEqual(['dez-4']);
    expect(getOriginalRituals('2026', TODAY, { search: 'Yule', category: 'Neumond' })).toEqual([]);
    expect(getOriginalRituals('2026', TODAY, { search: 'Vollmond-Transformationsritual' })).toEqual([]);
    expect(getOriginalRituals('2026', TODAY, { search: 'kein treffer' })).toEqual([]);
    expect(getOriginalRituals('2026', TODAY, { search: '  ' })).toHaveLength(4);
  });
});

describe('Berliner Tagesgrenzen, vergangen/kommend/zeitlos und Jahresfallback', () => {
  it('keeps an original for its whole Berlin day, and hides it at the next Berlin midnight', () => {
    const before = berlinDateKey(new Date('2026-12-09T22:59:59.999Z'));
    const after = berlinDateKey(new Date('2026-12-09T23:00:00Z'));
    expect(ids(getOriginalRituals('2026', before))).toContain('dez-3');
    expect(ids(getOriginalRituals('2026', after, { onlyUpcoming: false }))).not.toContain('dez-3');
  });
  it('handles summer time by Berlin civil day as well', () => {
    expect(ids(getOriginalRituals('2026', berlinDateKey(new Date('2026-06-30T21:59:59.999Z'))))).toContain('jun-4');
    expect(ids(getOriginalRituals('2026', berlinDateKey(new Date('2026-06-30T22:00:00Z'))))).not.toContain('jun-4');
  });
  it('falls back to the complete 2027 calendar after the final 2026 original and at year boundaries', () => {
    expect(getDefaultRitualScope(berlinDateTime('2026-12-28', '23:59'))).toBe('2026');
    expect(getAvailableRitualScopes(berlinDateTime('2026-12-29'))).toEqual(['2027', 'zeitlos']);
    for (const instant of ['2026-12-29T12:00:00Z', '2026-12-31T23:00:00Z', '2027-01-01T12:00:00Z', '2028-01-01T12:00:00Z']) {
      expect(getDefaultRitualScope(new Date(instant))).toBe('2027');
    }
    expect(getDefaultRitualScope(new Date('2025-12-31T23:00:00Z'))).toBe('2026');
    expect(getDefaultRitualScope(NOW, [])).toBe('2027');
  });
  it('separates explicit timeless fixtures from past, upcoming, invalid and different-year dates', () => {
    const originals = [fixture('3.12.2026', 'past'), fixture('4.12.2026', 'today'), fixture('9.12.2026', 'future'),
      fixture('immer', 'timeless'), fixture('31.11.2026', 'invalid'), fixture('1.1.2027', 'other-year')];
    expect(ids(getOriginalRituals('2026', TODAY, { onlyUpcoming: false }, originals))).toEqual(['today', 'future']);
    expect(ids(getOriginalRituals('zeitlos', TODAY, { onlyUpcoming: true }, originals))).toEqual(['timeless']);
    expect(getAvailableRitualScopes(NOW, originals)).toEqual(['2026', '2027', 'zeitlos']);
    expect(getAvailableRitualScopes(new Date('2028-01-01T12:00:00Z'), originals)).toEqual(['2027', 'zeitlos']);
    expect(getRitualCategories('zeitlos', TODAY, originals)).toEqual(['Alle', 'Jahreskreis']);
    expect(ids(getOriginalRituals('zeitlos', TODAY, { search: '  IMBOLC ', category: 'Jahreskreis' }, originals))).toEqual(['timeless']);
    expect(getOriginalRituals('zeitlos', TODAY, { search: 'Imbolc', category: 'Neumond' }, originals)).toEqual([]);
  });
});

describe('Vollständiger 2027-Kalender und bestehende Such-/Kategoriefilter bleiben erhalten', () => {
  it('retains all 58 calendar objects in order, even after 2027 when the optional date filter is off', () => {
    const snapshot = JSON.stringify(CALENDAR_ENTRIES_2027);
    for (const today of [TODAY, '2027-12-04', '2028-01-01']) {
      const visible = CALENDAR_ENTRIES_2027.filter(entry => matchesCalendarRitual(entry, today));
      expect(visible).toEqual(CALENDAR_ENTRIES_2027);
      expect(visible).toHaveLength(58);
      for (let index = 0; index < visible.length; index++) expect(visible[index]).toBe(CALENDAR_ENTRIES_2027[index]);
      expect(visible.filter(entry => entry.kind === 'mondritual')).toHaveLength(25);
      expect(visible.filter(entry => entry.kind === 'impuls')).toHaveLength(24);
      expect(visible.filter(entry => entry.kind === 'jahreskreis')).toHaveLength(9);
    }
    expect(JSON.stringify(CALENDAR_ENTRIES_2027)).toBe(snapshot);
  });
  it.each([['Alle', 58], ['Neumond', 13], ['Vollmond', 12], ['Viertelimpulse', 24], ['Jahreskreis', 9]] as const)('preserves category %s with %s events', (category, count) => {
    expect(CALENDAR_ENTRIES_2027.filter(entry => matchesCalendarRitual(entry, TODAY, { category }))).toHaveLength(count);
  });
  it('searches every 2027 title/impulse, body, zodiac, name and date as before, within its category', () => {
    for (const entry of CALENDAR_ENTRIES_2027) {
      const searches = entry.kind === 'impuls' ? [entry.impuls, entry.phase, entry.zeichen, entry.datum]
        : entry.kind === 'jahreskreis' ? [entry.titel, entry.original!.kurz, entry.name, entry.datum]
          : [entry.titel, entry.worum, entry.phase, entry.zeichen, entry.datum];
      for (const search of searches) expect(matchesCalendarRitual(entry, TODAY, { search: `  ${search.toLocaleLowerCase('de-DE')}  ` }), `${entry.id}: ${search}`).toBe(true);
    }
    const yule = CALENDAR_ENTRIES_2027.find(entry => entry.kind === 'jahreskreis' && entry.name === 'Yule')!;
    expect(matchesCalendarRitual(yule, TODAY, { search: 'Yule', category: 'Jahreskreis' })).toBe(true);
    expect(matchesCalendarRitual(yule, TODAY, { search: 'Yule', category: 'Viertelimpulse' })).toBe(false);
    expect(CALENDAR_ENTRIES_2027.filter(entry => matchesCalendarRitual(entry, TODAY, { search: 'kein treffer' }))).toEqual([]);
  });
  it('honors the optional 2027 filter without applying it to the mandatory 2026 past-date exclusion', () => {
    for (const entry of CALENDAR_ENTRIES_2027) {
      expect(matchesCalendarRitual(entry, entry.datum, { onlyUpcoming: true })).toBe(true);
      expect(matchesCalendarRitual(entry, '2028-01-01', { onlyUpcoming: true })).toBe(false);
    }
    expect(CALENDAR_ENTRIES_2027.filter(entry => matchesCalendarRitual(entry, TODAY, { onlyUpcoming: true }))).toHaveLength(58);
  });
});

describe('Übersicht: getrennte Routen, Originaldarstellung und vorhandener Page-Vertrag', () => {
  it('routes originals only to their existing original route and keeps the 2027 route', () => {
    const text = screen();
    expect(text).toContain("pathname: '/ritual-original/[id]', params: { id: item.ritual.id }");
    expect(text).toContain("pathname: '/ritual-2027/[id]', params: { id: item.entry.id }");
    expect(text).not.toContain("pathname: '/rituale/[slug]'");
    expect(text).toContain('{item.ritual.titel}');
    expect(text).toContain('{item.ritual.kurz}');
    expect(text).not.toMatch(/displayOriginalRitualText\(item\.ritual\./);
  });
  it('keeps Page as the sole vertical scroll owner and resets category on scope change', () => {
    const text = screen();
    expect(text).not.toContain('FlatList');
    expect(text).not.toContain('scrollEnabled={false}');
    expect(text).toContain('visible.map(');
    expect(text).toContain('<Page back>');
    expect(text).toContain("setSelectedScope(item); setCategory('Alle');");
    expect(text).toContain("scope === '2027' && <Pressable accessibilityRole=\"checkbox\"");
    expect(text).toContain("scope === 'zeitlos' ? null : itemDate(item)");
    expect(text).toContain('getDefaultRitualScope(new Date())');
    expect(text).toContain('useEffect(() => { setReady(true); }, [])');
    expect(text).not.toMatch(/fetch\(|requestPermission|setItem\(|trpc\./);
  });
});
