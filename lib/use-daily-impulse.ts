import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { DailyImpulse, getDailyImpulse, millisecondsUntilBerlinMidnight } from '../shared/daily-impulses';

export function useDailyImpulse(): DailyImpulse | null {
  // Export/SSR and hydration use the same initial state; do not freeze export date.
  const [impulse, setImpulse] = useState<DailyImpulse | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let disposed = false;
    const refresh = () => {
      if (disposed) return;
      const now = new Date();
      setImpulse(getDailyImpulse(now));
      if (timer) clearTimeout(timer);
      timer = setTimeout(refresh, millisecondsUntilBerlinMidnight(now) + 20);
    };
    refresh();
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') refresh(); });
    const browser = Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.addEventListener === 'function' && typeof window.removeEventListener === 'function';
    if (browser) { window.addEventListener('focus', refresh); window.addEventListener('pageshow', refresh); }
    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
      subscription.remove();
      if (browser) { window.removeEventListener('focus', refresh); window.removeEventListener('pageshow', refresh); }
    };
  }, []);
  return impulse;
}
