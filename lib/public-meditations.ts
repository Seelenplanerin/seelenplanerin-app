import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { getApiBaseUrl } from '@/constants/oauth';
import { getDailyPublicMeditation, mergePublicMeditations, millisecondsUntilNextMeditationDay, PublicMeditation } from './public-meditation-catalog';

// Preserve the existing API while also exposing pure helpers for Home/Plan/tests.
export * from './public-meditation-catalog';

export function usePublicMeditations() {
  const [items, setItems] = useState<PublicMeditation[]>(() => mergePublicMeditations());
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [today, setToday] = useState(() => new Date());
  const request = useRef<AbortController | null>(null);
  const revision = useRef(0);

  const reload = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const currentRevision = ++revision.current;
    const timer = setTimeout(() => controller.abort(), 10000);
    setLoading(true);
    try {
      // Existing public, read-only API only. No member endpoint or credentials.
      const response = await fetch(`${getApiBaseUrl()}/api/trpc/meditations.publicList`, { signal: controller.signal });
      if (!response.ok) throw new Error('unavailable');
      const body = await response.json();
      const list = body?.result?.data?.json ?? body?.result?.data;
      if (!Array.isArray(list)) throw new Error('invalid response');
      if (currentRevision === revision.current) {
        setItems(mergePublicMeditations(list));
        setFailed(false);
      }
    } catch {
      if (currentRevision === revision.current) {
        // Originals (and previously loaded public rows) stay accessible on failure.
        setFailed(true);
      }
    } finally {
      clearTimeout(timer);
      if (currentRevision === revision.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
    return () => { ++revision.current; request.current?.abort(); };
  }, [reload]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const refreshDay = () => {
      const now = new Date();
      setToday(now);
      clearTimeout(timer);
      timer = setTimeout(refreshDay, millisecondsUntilNextMeditationDay(now));
    };
    refreshDay();
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') refreshDay(); });
    // AppState covers native; visibility/focus also catch suspended mobile browsers.
    const onVisible = () => { if (document.visibilityState === 'visible') refreshDay(); };
    // React Native defines window = global, without DOM event-listener methods.
    const browserDocument = Platform.OS === 'web' && typeof document !== 'undefined' && typeof document.addEventListener === 'function' && typeof document.removeEventListener === 'function' ? document : null;
    const browserWindow = Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.addEventListener === 'function' && typeof window.removeEventListener === 'function' ? window : null;
    browserDocument?.addEventListener('visibilitychange', onVisible);
    browserWindow?.addEventListener('focus', refreshDay);
    return () => {
      clearTimeout(timer);
      subscription.remove();
      browserDocument?.removeEventListener('visibilitychange', onVisible);
      browserWindow?.removeEventListener('focus', refreshDay);
    };
  }, []);

  return { items, loading, failed, reload, dailyMeditation: getDailyPublicMeditation(items, today) ?? undefined };
}
