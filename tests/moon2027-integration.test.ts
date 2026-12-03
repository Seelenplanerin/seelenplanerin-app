import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
vi.mock('react-native', () => ({ Linking: { openURL: vi.fn() }, Platform: { OS: 'web' }, Alert: { alert: vi.fn() } }));
import { SHOP, WEBINAR, isApprovedExternalUrl } from '../lib/seelen-links';
import { routeRedirect } from '../lib/route-policy';
const source = (p:string) => readFileSync(p,'utf8');
describe('gezielte Webinar-/Shopintegration ohne neue Verkaufsversprechen', () => {
  it('uses the explicitly requested temporary shop and exact webinar address', () => {
    expect(SHOP).toBe('https://dieseelenplanerin.de/shop'); expect(WEBINAR).toBe('https://www.seelenplanerin.de/inbound-termine');
    expect(isApprovedExternalUrl(SHOP)).toBe(true); expect(isApprovedExternalUrl(WEBINAR)).toBe(true);
    for(const url of ['https://www.seelenplanerin.de/inbound-termine-falsch','https://www.seelenplanerin.de/inbound-termine?anderes=ziel','https://www.seelenplanerin.de.evil.invalid/inbound-termine','http://www.seelenplanerin.de/inbound-termine']) expect(isApprovedExternalUrl(url)).toBe(false);
  });
  it('shows only the supplied calm webinar wording', () => {
    const s=source('components/webinar-card.tsx');
    for(const text of ['Der Inbound-Effekt','Kostenloses Webinar mit Meditation, 43 Minuten','Platz sichern','openExternal(WEBINAR)']) expect(s).toContain(text);
    expect(s).not.toMatch(/nur noch|letzte Plätze|€|Countdown/i);
  });
  it('places the webinar first in Lara and directly below the result consultation', () => {
    const l=source('app/(tabs)/lara.tsx'), p=source('app/(tabs)/seelenplan.tsx');
    expect(l.indexOf('<WebinarCard')).toBeLessThan(l.indexOf("(['klang'"));
    expect(l).toContain('<RitualSetCatalog'); expect(l).toContain('openExternal(SHOP)');
    const result=p.slice(p.indexOf('const result = resultFor'));
    expect(result.indexOf('<WebinarCard')).toBeGreaterThan(result.indexOf('title="Mit Lara besprechen"'));
    expect(p.slice(0,p.indexOf('const result = resultFor'))).not.toContain('<WebinarCard');
  });
  it('updates the Home announcement without any permission prompt, write or backend request', () => {
    const s=source('app/(tabs)/index.tsx'); expect(s).toContain('getUpcomingRitual2027(now)'); expect(s).toContain('next-ritual-preview'); expect(s).toContain('getMoonEvent2027ForDate(now)');
    expect(s).not.toMatch(/requestPermission|fetch\(|setItem\(/); expect(s).toContain("'/ritual-2027/[id]'" );
  });
  it('does not hydrate a build-date moon or daily meditation as the current device date', () => {
    const home = source('app/(tabs)/index.tsx'), moon = source('app/(tabs)/mond.tsx');
    expect(home).toContain('useState<Date | null>(null)');
    expect(home).toContain('now ? getMoonPhaseForDate(now) : null');
    expect(home).toContain('!!now && !!dailyMeditation');
    expect(moon).toContain('const [ready, setReady] = useState(false)');
    expect(moon).toContain('return ready ? <MondContent /> : <Page back>{null}</Page>');
  });
});

describe('neue Route ohne Aufweichen alter Sperren', () => {
  it('allows calendar detail links but retains hidden/unknown redirects', () => {
    expect(routeRedirect('/ritual-2027/mond-2027-01-07')).toBeNull();
    expect(routeRedirect('/runen')).toBe('/');
    expect(routeRedirect('/shop')).toBe('/');
    expect(routeRedirect('/unbekannt-2027')).toBe('/');
  });
});
