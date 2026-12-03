import { TodayRouteFallback } from '@/lib/route-policy-guard';

/** Override Expo's generated sitemap so it cannot expose legacy navigation links. */
export default function SitemapFallbackScreen() {
  return <TodayRouteFallback />;
}
