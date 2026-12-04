import { RITUALE_2026, RITUAL_KATEGORIEN, type Ritual } from '../data/rituale-kalender';
import { berlinDateKey, calendarEntryTitle, type CalendarEntry2027 } from './moon-calendar-2027';

export type RitualLibraryScope = '2026' | '2027' | 'zeitlos';
type OriginalDate = { kind: 'dated'; key: string } | { kind: 'timeless' } | { kind: 'invalid' };
export interface RitualLibraryFilter { search?: string; category?: string; onlyUpcoming?: boolean }
const CALENDAR_CATEGORIES = ['Alle', 'Neumond', 'Vollmond', 'Viertelimpulse', 'Jahreskreis'];
const TIMELESS_DATES = new Set(['', 'immer', 'zeitlos', 'jederzeit']);
// The same three originals are already editorially approved as time-independent
// in lib/moon-ritual.ts (GENERIC_RITUAL_IDS). Their archived dates stay unchanged.
// Do not infer timelessness from categories: many contain seasonal/event text.
const TIMELESS_ORIGINAL_IDS = new Set(['apr-2', 'mar-4', 'mai-5']);
const normalize = (text: string) => text.trim().toLocaleLowerCase('de-DE');

/** Only explicit undated markers are timeless; a category or a bad date never is. */
export function parseOriginalRitualDate(value: string): OriginalDate {
  const date = normalize(value);
  if (TIMELESS_DATES.has(date)) return { kind: 'timeless' };
  const german = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(date);
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!german && !iso) return { kind: 'invalid' };
  const [year, month, day] = german
    ? [Number(german[3]), Number(german[2]), Number(german[1])]
    : [Number(iso![1]), Number(iso![2]), Number(iso![3])];
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (year < 1000 || parsed.getUTCFullYear() !== year || parsed.getUTCMonth() + 1 !== month || parsed.getUTCDate() !== day) return { kind: 'invalid' };
  return { kind: 'dated', key: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}` };
}

/** Past dated originals stay hidden, independently of the optional 2027 date filter. */
export function getOriginalRituals(
  scope: '2026' | 'zeitlos', today: string, filter: RitualLibraryFilter = {}, originals: readonly Ritual[] = RITUALE_2026,
): Ritual[] {
  const term = normalize(filter.search ?? '');
  return originals.filter(ritual => {
    const date = parseOriginalRitualDate(ritual.datum);
    const inScope = scope === 'zeitlos' ? date.kind === 'timeless' || TIMELESS_ORIGINAL_IDS.has(ritual.id)
      : date.kind === 'dated' && date.key.startsWith('2026-') && date.key >= today;
    const text = `${ritual.titel} ${ritual.kurz} ${ritual.kategorie} ${ritual.datum} ${date.kind === 'dated' ? date.key : ''}`;
    return inScope && (!filter.category || filter.category === 'Alle' || ritual.kategorie === filter.category)
      && (!term || normalize(text).includes(term));
  }).sort((a, b) => {
    const left = parseOriginalRitualDate(a.datum);
    const right = parseOriginalRitualDate(b.datum);
    return left.kind === 'dated' && right.kind === 'dated' ? left.key.localeCompare(right.key) : 0;
  });
}

export function getAvailableRitualScopes(now: Date, originals: readonly Ritual[] = RITUALE_2026): RitualLibraryScope[] {
  const today = berlinDateKey(now);
  return [
    ...(getOriginalRituals('2026', today, {}, originals).length ? ['2026' as const] : []),
    '2027',
    ...(getOriginalRituals('zeitlos', today, {}, originals).length ? ['zeitlos' as const] : []),
  ];
}

export function getDefaultRitualScope(now: Date, originals: readonly Ritual[] = RITUALE_2026): RitualLibraryScope {
  const year = berlinDateKey(now).slice(0, 4);
  return year === '2026' && getAvailableRitualScopes(now, originals).includes('2026') ? '2026' : '2027';
}

export function getRitualCategories(scope: RitualLibraryScope, today: string, originals: readonly Ritual[] = RITUALE_2026): string[] {
  if (scope === '2027') return [...CALENDAR_CATEGORIES];
  const categories = new Set(getOriginalRituals(scope, today, {}, originals).map(ritual => ritual.kategorie));
  return RITUAL_KATEGORIEN.filter(category => category === 'Alle' || categories.has(category as Ritual['kategorie']));
}

export function matchesCalendarRitual(entry: CalendarEntry2027, today: string, filter: RitualLibraryFilter = {}): boolean {
  if (filter.onlyUpcoming && entry.datum < today) return false;
  const category = filter.category ?? 'Alle';
  const matchesCategory = category === 'Alle' || (category === 'Jahreskreis' ? entry.kind === 'jahreskreis'
    : category === 'Viertelimpulse' ? entry.kind === 'impuls' : entry.kind === 'mondritual' && entry.phase === category);
  const term = normalize(filter.search ?? '');
  const text = `${calendarEntryTitle(entry)} ${entry.kind === 'impuls' ? entry.impuls : entry.worum ?? ''} ${entry.kind !== 'jahreskreis' ? `${entry.phase} ${entry.zeichen}` : entry.name} ${entry.datum}`;
  return matchesCategory && (!term || normalize(text).includes(term));
}
