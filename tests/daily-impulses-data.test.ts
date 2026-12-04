import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DAILY_IMPULSES, getBerlinDateKey, getDailyImpulse, getDailyImpulseLabel, formatDailyImpulseDate, millisecondsUntilBerlinMidnight, DAILY_IMPULSE_PUSH_TITLE } from '../shared/daily-impulses';
const source = readFileSync(new URL('./fixtures/daily-impulses-original.txt', import.meta.url), 'utf8');
const originals = [...source.matchAll(/^(\d{2})\.(\d{2})\.(\d{4}) \(([A-Za-z]+)\): (.+)$/gm)].map(m => {
  const [sentence, type, button] = m[5].split(' | ');
  return { date: `${m[3]}-${m[2]}-${m[1]}`, impulse: sentence, type: type === 'Einladung Seelenklang' ? 'seelenklang' : type === 'Einladung Seelenakademie' ? 'seelenakademie' : 'impuls', link: button?.replace('Knopf: ', '') ?? null };
});

describe('58 gelieferte Originalimpulse', () => {
  it('hat genau 58 lückenlose, eindeutige Tage, keine doppelten Einträge', () => {
    expect(originals).toHaveLength(58); expect(DAILY_IMPULSES).toEqual(originals);
    expect(new Set(DAILY_IMPULSES.map(x => x.date)).size).toBe(58);
    const first = Date.parse('2026-12-05T12:00:00Z');
    expect(DAILY_IMPULSES.map(x => x.date)).toEqual(Array.from({ length: 58 }, (_, i) => new Date(first + i * 86400000).toISOString().slice(0, 10)));
  });
  it.each(originals)('$date: übernimmt Satz, Satzzeichen, Typ und Link unverändert', original => {
    expect(getDailyImpulse(new Date(`${original.date}T06:00:00Z`))).toEqual(original);
    expect(getDailyImpulse(new Date(`${original.date}T22:59:59Z`))).toEqual(original);
  });
  it('hat ausschließlich die acht erlaubten Calendly-Einladungstage', () => {
    const invitations = DAILY_IMPULSES.filter(x => x.link);
    expect(invitations.map(x => x.date)).toEqual(['2026-12-11', '2026-12-18', '2026-12-22', '2027-01-06', '2027-01-08', '2027-01-15', '2027-01-22', '2027-01-29']);
    expect(invitations.every(x => x.link === 'https://calendly.com/hallo-seelenplanerin/30min')).toBe(true);
  });
  it('beschriftet normale und beide Einladungstypen richtig', () => {
    expect(['impuls', 'seelenklang', 'seelenakademie'].map(x => getDailyImpulseLabel(x as any))).toEqual(['Dein Impuls', 'Seelenklang', 'Seelenakademie']);
    expect(formatDailyImpulseDate('2027-01-13')).toBe('MITTWOCH, 13. JANUAR');
    expect(DAILY_IMPULSE_PUSH_TITLE).toBe('Dein Impuls für heute 🤍');
  });
  it('wechselt beim Berliner Jahreswechsel exakt auf den neuen Satz', () => {
    expect(getDailyImpulse(new Date('2026-12-31T22:59:59.999Z')).date).toBe('2026-12-31');
    expect(getDailyImpulse(new Date('2026-12-31T23:00:00.000Z')).date).toBe('2027-01-01');
    expect(getBerlinDateKey(new Date('2026-12-04T23:00:00Z'))).toBe('2026-12-05');
  });
  it('rechnet den Tageswechsel auch an kurzen und langen Zeitumstellungstagen korrekt', () => {
    expect(millisecondsUntilBerlinMidnight(new Date('2027-03-27T23:00:00Z'))).toBe(23 * 3600000);
    expect(millisecondsUntilBerlinMidnight(new Date('2027-10-30T22:00:00Z'))).toBe(25 * 3600000);
    expect(millisecondsUntilBerlinMidnight(new Date('2026-12-10T22:59:59.900Z'))).toBe(100);
  });
  it('erfindet außerhalb der Datei keinen Satz, kein Angebot und keinen Link', () => {
    for (const date of ['2026-12-04', '2027-02-01']) {
      const result = getDailyImpulse(new Date(date + 'T12:00:00Z'));
      expect(result.impulse).toBe('Ruhe musst du dir nicht verdienen.');
      expect(result.impulse.length).toBeLessThanOrEqual(90); expect(result.link).toBeNull();
      expect(result.type).toBe('impuls'); expect(result.impulse).not.toMatch(/[—–]|https?:|\d+\s*€/);
    }
  });
});
