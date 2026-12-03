import { TodayRouteFallback } from '@/lib/route-policy-guard';

/** Unknown native links and static-export fallback pages always return to Heute. */
export default function NotFoundScreen() {
  return <TodayRouteFallback />;
}
