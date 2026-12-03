import original from '@/data/redesign/seelenplan-original.json';

export const planTexts = original;
export type OfferId = 'klang' | 'akademie' | 'table';
export type PlanAnswers = { ort: keyof typeof original.ORT; nacht: keyof typeof original.NACHT; schutz: keyof typeof original.SCH; gabe: keyof typeof original.G; eigenes: 'nein' | 'idee' | 'hakt' | 'voll'; karte: keyof typeof original.K };
export type SavedPlan = { version: 1; id: string; answers: PlanAnswers; startedOn: string; completed: number[] };
export const PLAN_KEY = 'seelenplanerin_seelenplan_v1';
export const PLAN_HISTORY_KEY = 'seelenplanerin_seelenplan_verlauf_v1';
export const EVENING_TASK = 'Sag dir heute Abend deinen Satz laut.';
export const PLAN_DISCLAIMER = 'Dein Seelenplan ist eine Einladung zum Nachspüren. Er stellt keine Diagnose und ersetzt keine Therapie.';

// Calendar dates on the user's device, deliberately not UTC / 24-hour intervals.
export function localDateKey(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
function ordinal(key: string) { const [y, m, d] = key.split('-').map(Number); return Date.UTC(y, m - 1, d) / 86400000; }
export function unlockedDays(plan: Pick<SavedPlan, 'startedOn'>, date = new Date()): number { return Math.min(7, Math.max(0, Math.floor(ordinal(localDateKey(date)) - ordinal(plan.startedOn)) + 1)); }
export function dayDate(plan: Pick<SavedPlan, 'startedOn'>, day: number): string {
  const [y, m, d] = plan.startedOn.split('-').map(Number); const date = new Date(y, m - 1, d + day - 1);
  return date.toLocaleDateString('de-DE', { day: 'numeric', month: 'long' });
}
export function isValidAnswers(value: unknown): value is PlanAnswers {
  if (!value || typeof value !== 'object') return false;
  const a = value as PlanAnswers;
  return Object.hasOwn(original.ORT, a.ort) && Object.hasOwn(original.NACHT, a.nacht) && Object.hasOwn(original.SCH, a.schutz) && Object.hasOwn(original.G, a.gabe) && ['nein', 'idee', 'hakt', 'voll'].includes(a.eigenes) && Object.hasOwn(original.K, a.karte);
}
export function recommendation(a: Pick<PlanAnswers, 'eigenes'>): OfferId { return a.eigenes === 'voll' ? 'table' : a.eigenes === 'idee' || a.eigenes === 'hakt' ? 'akademie' : 'klang'; }
export function resultFor(a: PlanAnswers) {
  const pattern = original.SCH[a.schutz];
  return { card: original.K[a.karte], gift: original.G[a.gabe], pattern, place: original.ORT[a.ort], night: original.NACHT[a.nacht], sentence: `Ich darf ${pattern[2]}, ohne ${pattern[3]}.`, firstTask: original.TAG[a.ort], secondTask: a.eigenes === 'nein' ? 'Schreib auf, was du dir selbst gern sagen würdest. Einen Satz, handschriftlich.' : a.eigenes === 'voll' ? 'Schreib fünf Aufgaben auf, die nicht du machen musst.' : 'Frag drei Menschen: „Wofür würdest du zu mir kommen?“ Schreib ihre Worte genau auf.', offer: recommendation(a) };
}
export function taskForDay(a: PlanAnswers, day: number): string | null { const r = resultFor(a); return day === 1 ? r.firstTask : day === 2 ? r.secondTask : null; }
export const testCardNumbers: Record<PlanAnswers['karte'], number> = { baum: 5, wege: 22, herz: 24, sonne: 31, schluessel: 33, anker: 35 };
