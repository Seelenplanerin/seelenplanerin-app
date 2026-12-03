import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { localDateKey } from '@/lib/seelenplan';
import cards from '@/data/redesign/kartentexte.json';
export const DAILY_CARD_KEY = 'seelenplanerin_lenormand_tageskarte_v1';
export type DailyCard = { date: string; number: number; revealed: boolean };
let pending: Promise<DailyCard> | null = null;
const listeners = new Set<() => void>();
export function randomCardNumber(): number {
  const values = new Uint32Array(1);
  if (typeof globalThis.crypto?.getRandomValues === 'function') { globalThis.crypto.getRandomValues(values); return values[0] % 36 + 1; }
  return Math.floor(Math.random() * 36) + 1;
}
export async function loadDailyCard(): Promise<DailyCard> {
  if (pending) return pending;
  pending = (async () => {
    const date = localDateKey();
    const raw = await AsyncStorage.getItem(DAILY_CARD_KEY);
    const saved = raw ? JSON.parse(raw) as DailyCard : null;
    if (saved?.date === date && saved.number >= 1 && saved.number <= 36) return saved;
    const next = { date, number: randomCardNumber(), revealed: false };
    await AsyncStorage.setItem(DAILY_CARD_KEY, JSON.stringify(next));
    return next;
  })();
  try { return await pending; } finally { pending = null; }
}
export function useDailyCard() {
  const [daily, setDaily] = useState<DailyCard | null>(null);
  const [error, setError] = useState(false);
  const refresh = useCallback(async () => { try { setDaily(await loadDailyCard()); setError(false); } catch { setError(true); } }, []);
  useEffect(() => {
    void refresh(); listeners.add(refresh);
    const timer = setInterval(() => { void refresh(); }, 15000);
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); });
    return () => { clearInterval(timer); subscription.remove(); listeners.delete(refresh); };
  }, [refresh]);
  const reveal = async () => {
    try {
      const current = await loadDailyCard();
      const next = { ...current, revealed: true };
      await AsyncStorage.setItem(DAILY_CARD_KEY, JSON.stringify(next)); setDaily(next); listeners.forEach(fn => fn());
    } catch { setError(true); }
  };
  return { daily, card: daily ? cards.find(c => c.nummer === daily.number)! : null, reveal, error, refresh };
}
