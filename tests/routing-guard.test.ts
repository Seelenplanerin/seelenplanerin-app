import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// The existing project ships react-dom but not @types/react-dom; no dependency change needed.
const { renderToStaticMarkup } = require('react-dom/server') as { renderToStaticMarkup: (element: React.ReactNode) => string };
const state = vi.hoisted(() => ({ pathname: '/' }));
vi.mock('react-native', () => ({ Platform: { OS: 'web' } }));
vi.mock('expo-router', () => ({
  usePathname: () => state.pathname,
  Redirect: ({ href }: { href: string }) => React.createElement('span', { 'data-redirect': href }),
}));
vi.mock('expo-router/head', () => ({ default: ({ children }: { children: React.ReactNode }) => React.createElement(React.Fragment, null, children) }));
import { RoutePolicyGuard, TodayRouteFallback } from '../lib/route-policy-guard';

function SecretLegacyContent(): never { throw new Error('Verborgene Seite darf niemals gemountet/gerendert werden'); }
const guarded = (screenPath?: string) => renderToStaticMarkup(React.createElement(RoutePolicyGuard, { screenPath, children: React.createElement(SecretLegacyContent) }));

describe('Route-Schutz vor Screen-Mount und während statischem Export', () => {
  beforeEach(() => { state.pathname = '/'; });
  it.each(['/runen', '/runen/set/123', '/content/alt', '/aura', '/musik', '/favoriten', '/raunaechte', '/runen-quiz', '/unbekannt'])('rendert weder Altinhalt noch dessen Hooks für %s', pathname => {
    state.pathname = pathname;
    const html = guarded();
    expect(html).toContain('http-equiv="refresh"');
    expect(html).toContain('content="0;url=/"');
    expect(html).toContain('href="/"');
    expect(html).toContain('noindex, nofollow');
  });
  it('schützt auch eine alte Stack-Szene im Hintergrund', () => {
    state.pathname = '/lara'; expect(guarded('aura')).toContain('0;url=/');
  });
  it('schützt auch einen alten Tab im Hintergrund', () => {
    state.pathname = '/ich'; expect(guarded('runen')).toContain('0;url=/');
  });
  it.each(['/community', '/community-premium', '/mond', '/rituale', '/journal', '/journal/write', '/admin', '/seelenjournal', '/angebot/akademie', '/ritual-original/ritual-1', '/oauth/callback'])('rendert erforderliche Seite %s unberührt', pathname => {
    state.pathname = pathname;
    const html = renderToStaticMarkup(React.createElement(RoutePolicyGuard, { children: React.createElement('main', null, 'Erlaubt') }));
    expect(html).toBe('<main>Erlaubt</main>');
  });
  it('erlaubt den Root-Tabnavigator als Hülle', () => {
    const html = renderToStaticMarkup(React.createElement(RoutePolicyGuard, { screenPath: '(tabs)', children: React.createElement('main', null, 'Heute') }));
    expect(html).toBe('<main>Heute</main>');
  });
  it('hat für unbekannte statische Seiten eine eigenständig funktionierende HTML-Weiterleitung', () => {
    const html = renderToStaticMarkup(React.createElement(TodayRouteFallback));
    expect(html).toContain('0;url=/'); expect(html).not.toContain('Unmatched'); expect(html).not.toContain('sitemap');
  });
});
