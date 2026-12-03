import { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import { isValidAnswers, localDateKey, PLAN_HISTORY_KEY, PLAN_KEY, PlanAnswers, SavedPlan } from '@/lib/seelenplan';
const listeners = new Set<() => void>();
export function useSeelenplan() {
  const [plan, setPlan] = useState<SavedPlan | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [today, setToday] = useState(localDateKey());
  const reload = useCallback(async () => {
    try {
      const raw = await AsyncStorage.getItem(PLAN_KEY);
      if (!raw) setPlan(null);
      else { const saved = JSON.parse(raw); if (!isValidAnswers(saved.answers) || !/^\d{4}-\d{2}-\d{2}$/.test(saved.startedOn)) throw new Error('invalid'); setPlan(saved); }
      setError(false);
    } catch { setError(true); } finally { setLoading(false); }
  }, []);
  useEffect(() => {
    void reload(); listeners.add(reload);
    const refresh = () => { setToday(localDateKey()); void reload(); };
    const timer = setInterval(() => setToday(localDateKey()), 15000);
    const sub = AppState.addEventListener('change', state => { if (state === 'active') refresh(); });
    return () => { listeners.delete(reload); clearInterval(timer); sub.remove(); };
  }, [reload]);
  const save = async (answers: PlanAnswers) => {
    if (!isValidAnswers(answers)) throw new Error('incomplete');
    const old = await AsyncStorage.getItem(PLAN_KEY);
    if (old) {
      const previous = JSON.parse(await AsyncStorage.getItem(PLAN_HISTORY_KEY) || '[]');
      await AsyncStorage.setItem(PLAN_HISTORY_KEY, JSON.stringify([...previous, JSON.parse(old)]));
    }
    const next: SavedPlan = { version: 1, id: Date.now().toString(36), answers, startedOn: localDateKey(), completed: [] };
    await AsyncStorage.setItem(PLAN_KEY, JSON.stringify(next)); setPlan(next); listeners.forEach(fn => fn()); return next;
  };
  const toggle = async (day: number) => {
    if (!plan) return;
    const next = { ...plan, completed: plan.completed.includes(day) ? plan.completed.filter(d => d !== day) : [...plan.completed, day] };
    await AsyncStorage.setItem(PLAN_KEY, JSON.stringify(next)); setPlan(next); listeners.forEach(fn => fn());
  };
  return { plan, loading, error, reload, save, toggle, today };
}
