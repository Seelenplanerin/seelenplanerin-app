import originals from './daily-impulses-data.json';

export type DailyImpulseType = 'impuls' | 'seelenklang' | 'seelenakademie';
export type DailyImpulse = Readonly<{ date: string; impulse: string; type: DailyImpulseType; link: string | null }>;
export const DAILY_IMPULSE_PUSH_TITLE = 'Dein Impuls für heute 🤍';
export const DAILY_IMPULSE_FIRST_DATE = '2026-12-05';
export const DAILY_IMPULSE_LAST_DATE = '2027-01-31';
export const DAILY_IMPULSE_MORNING_HOUR = 7;
export const DAILY_IMPULSES: readonly DailyImpulse[] = originals as DailyImpulse[];
const byDate = new Map(DAILY_IMPULSES.map(entry => [entry.date, entry]));

const berlinDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit',
});
export function getBerlinDateKey(now: Date): string {
  const parts = berlinDate.formatToParts(now);
  const value = (name: string) => parts.find(part => part.type === name)!.value;
  return `${value('year')}-${value('month')}-${value('day')}`;
}

/** Originals take precedence over every legacy or locally edited impulse.
 * Outside the provided date range, reuse Lara's explicitly supplied one-sentence
 * example instead of inventing a new text or calling an AI service.
 */
export function getDailyImpulse(now: Date): DailyImpulse {
  const date = getBerlinDateKey(now);
  return byDate.get(date) ?? { date, impulse: 'Ruhe musst du dir nicht verdienen.', type: 'impuls', link: null };
}

export function getDailyImpulseLabel(type: DailyImpulseType): string {
  return type === 'seelenklang' ? 'Seelenklang' : type === 'seelenakademie' ? 'Seelenakademie' : 'Dein Impuls';
}
export function formatDailyImpulseDate(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString('de-DE', {
    timeZone: 'Europe/Berlin', weekday: 'long', day: 'numeric', month: 'long',
  }).toLocaleUpperCase('de-DE');
}

/** Find the next Berlin date boundary, including the 23/25-hour DST days.
 * No assumption about the device's time zone or a constant UTC offset.
 */
export function millisecondsUntilBerlinMidnight(now: Date): number {
  const today = getBerlinDateKey(now);
  const time = now.getTime();
  let low = 0;
  let high = 27 * 60 * 60 * 1000;
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (getBerlinDateKey(new Date(time + middle)) === today) low = middle;
    else high = middle;
  }
  return high;
}
