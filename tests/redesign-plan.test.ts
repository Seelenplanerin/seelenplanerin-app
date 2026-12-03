import { describe, expect, it, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
vi.mock('react-native', () => ({ Linking: { openURL: vi.fn() }, Platform: { OS: 'web' }, Alert: { alert: vi.fn() }, AppState: { addEventListener: () => ({ remove() {} }) } }));
vi.mock('@/constants/oauth', () => ({ getApiBaseUrl: () => 'http://preview.invalid' }));
const storage = vi.hoisted(() => new Map<string, string>());
vi.mock('@react-native-async-storage/async-storage', () => ({ default: { getItem: async (key: string) => storage.get(key) ?? null, setItem: async (key: string, value: string) => { storage.set(key, value); } } }));
import { dayDate, EVENING_TASK, isValidAnswers, localDateKey, PlanAnswers, planTexts, recommendation, resultFor, taskForDay, unlockedDays } from '../lib/seelenplan';
import { APPOINTMENT, isApprovedExternalUrl, RAUHNAECHTE, SESSIONS, SHOP, whatsappFor } from '../lib/seelen-links';
import { DAILY_CARD_KEY, loadDailyCard, randomCardNumber } from '../lib/daily-card';
import { hasRealAudio } from '../lib/public-meditations';
import cards from '../data/redesign/kartentexte.json';
const base: PlanAnswers = { ort: 'liebe', nacht: 'er', schutz: 'geben', gabe: 'zuhoeren', eigenes: 'nein', karte: 'herz' };

describe('Unveränderte Originaltexte', () => {
  it('übernimmt sämtliche gelieferten Testdaten wörtlich', () => {
    const source = fs.readFileSync('tests/fixtures/seelenplan-original.html', 'utf8').split('<script>')[1].split('let a={}')[0];
    const expected = vm.runInNewContext(source + ';({K,F,ORT,NACHT,SCH,G,TAG,T,L})', {}, { timeout: 1000 });
    expect(JSON.parse(JSON.stringify(expected))).toEqual(planTexts);
  });
  it.each([['nein', 'klang'], ['idee', 'akademie'], ['hakt', 'akademie'], ['voll', 'table']] as const)('ordnet %s unverändert %s zu', (eigenes, offer) => {
    expect(recommendation({ eigenes })).toBe(offer); expect(resultFor({ ...base, eigenes }).offer).toBe(offer);
  });
  it('bildet jeden Satz exakt nach HTML', () => {
    for (const schutz of Object.keys(planTexts.SCH) as PlanAnswers['schutz'][]) {
      const s = planTexts.SCH[schutz]; expect(resultFor({ ...base, schutz }).sentence).toBe(`Ich darf ${s[2]}, ohne ${s[3]}.`);
    }
  });
  it('verwendet exakt Tag 1 und Tag 2 und jeden Abend den gewünschten Satz', () => {
    expect(taskForDay(base, 1)).toBe(planTexts.TAG.liebe);
    expect(taskForDay(base, 2)).toBe('Schreib auf, was du dir selbst gern sagen würdest. Einen Satz, handschriftlich.');
    expect(taskForDay({ ...base, eigenes: 'voll' }, 2)).toBe('Schreib fünf Aufgaben auf, die nicht du machen musst.');
    expect(taskForDay({ ...base, eigenes: 'idee' }, 2)).toBe('Frag drei Menschen: „Wofür würdest du zu mir kommen?“ Schreib ihre Worte genau auf.');
    expect(taskForDay(base, 3)).toBeNull(); expect(EVENING_TASK).toBe('Sag dir heute Abend deinen Satz laut.');
  });
  it('weist unvollständige oder unbekannte Antworten zurück', () => { expect(isValidAnswers(base)).toBe(true); expect(isValidAnswers({})).toBe(false); expect(isValidAnswers({ ...base, schutz: 'fremd' })).toBe(false); });
  it('umfasst alle 36 Originalkarten mit existierendem Originalbild', () => {
    expect(cards).toHaveLength(36); expect(new Set(cards.map(c => c.nummer)).size).toBe(36);
    for (const c of cards) { expect(fs.existsSync(path.resolve('assets/redesign', c.bild))).toBe(true); expect(c.bedeutung && c.einladung && c.frage).toBeTruthy(); }
    const delivered = JSON.parse(fs.readFileSync('tests/fixtures/kartentexte-original.json', 'utf8')); expect(cards).toEqual(delivered);
  });
});
describe('Kalendertage statt 24-Stunden-Sperre', () => {
  it('öffnet nächsten Tag direkt nach Mitternacht und behält verpasste Tage', () => {
    const p = { startedOn: '2026-12-01' };
    expect(unlockedDays(p, new Date(2026, 11, 1, 23, 59))).toBe(1);
    expect(unlockedDays(p, new Date(2026, 11, 2, 0, 1))).toBe(2);
    expect(unlockedDays(p, new Date(2026, 11, 5))).toBe(5);
    expect(unlockedDays(p, new Date(2027, 0, 1))).toBe(7);
    expect(unlockedDays(p, new Date(2026, 10, 30))).toBe(0);
  });
  it('funktioniert über Jahreswechsel und Sommerzeitwechsel', () => {
    expect(unlockedDays({ startedOn: '2026-12-31' }, new Date(2027, 0, 1))).toBe(2);
    expect(unlockedDays({ startedOn: '2027-03-27' }, new Date(2027, 2, 29))).toBe(3);
    expect(dayDate({ startedOn: '2026-12-31' }, 2)).toBe('1. Januar');
    expect(localDateKey(new Date(2026, 11, 31, 23, 58))).toBe('2026-12-31');
  });
});
describe('Tageskarte nur lokal', () => {
  beforeEach(() => { storage.clear(); vi.useRealTimers(); });
  it('wählt für gleichzeitige Anfragen nur eine Karte und bewahrt Aufdecken', async () => {
    const [a, b] = await Promise.all([loadDailyCard(), loadDailyCard()]); expect(a).toEqual(b); expect(a.revealed).toBe(false);
    storage.set(DAILY_CARD_KEY, JSON.stringify({ ...a, revealed: true })); expect((await loadDailyCard()).revealed).toBe(true);
  });
  it('wechselt am neuen Kalendertag zurück auf die verdeckte Karte', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 1, 23, 59)); const first = await loadDailyCard();
    storage.set(DAILY_CARD_KEY, JSON.stringify({ ...first, revealed: true }));
    vi.setSystemTime(new Date(2026, 11, 2, 0, 0)); const next = await loadDailyCard(); expect(next.date).toBe('2026-12-02'); expect(next.revealed).toBe(false); vi.useRealTimers();
  });
  it('liefert nur eine der 36 Karten', () => { for (let i = 0; i < 200; i++) { const n = randomCardNumber(); expect(n).toBeGreaterThanOrEqual(1); expect(n).toBeLessThanOrEqual(36); } });
});
describe('Externe Ziele und Audiofilter', () => {
  it('erlaubt nur die ausdrücklich gewollten neuen Ziele', () => {
    for (const url of [APPOINTMENT, SHOP, RAUHNAECHTE, ...Object.values(planTexts.L), ...SESSIONS.map(s => s.url), whatsappFor('klang'), whatsappFor('akademie'), whatsappFor('table')]) expect(isApprovedExternalUrl(url)).toBe(true);
    for (const url of ['http://dieseelenplanerin.de', 'https://dieseelenplanerin.de.evil.test/', 'https://evil.test', 'https://wa.me/491234567', 'https://calendly.com/fremd', 'https://www.dieseelenplanerin.store/fremd', 'https://x:d@dieseelenplanerin.de']) expect(isApprovedExternalUrl(url)).toBe(false);
  });
  it.each(['klang', 'akademie', 'table'] as const)('verwendet den exakten WhatsApptext für %s', id => { const u = new URL(whatsappFor(id)); expect(u.searchParams.get('text')).toBe(`Hallo Lara, ich komme aus deiner App und hätte gern mehr Infos: ${planTexts.T[id][1]}.`); });
  it('zeigt keine Platzhalter, Premiumdaten oder unsicheren Audiolinks', () => {
    const m = { id: 1, title: 'Vorhanden', audioUrl: 'https://audio.invalid/original.mp3', isPremium: 0, isActive: 1 };
    expect(hasRealAudio(m)).toBe(true); expect(hasRealAudio({ ...m, audioUrl: '' })).toBe(false); expect(hasRealAudio({ ...m, isPremium: 1 })).toBe(false); expect(hasRealAudio({ ...m, isActive: 0 })).toBe(false); expect(hasRealAudio({ ...m, audioUrl: 'javascript:alert(1)' })).toBe(false);
  });
});
