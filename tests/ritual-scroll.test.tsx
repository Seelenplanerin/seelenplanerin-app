import React from 'react';
import { describe, expect, it, vi } from 'vitest';
const { renderToStaticMarkup } = require('react-dom/server') as { renderToStaticMarkup: (element: React.ReactNode) => string };
const params = vi.hoisted(() => ({ id: 'mai-5' }));
vi.mock('expo-router', () => ({ useLocalSearchParams: () => params }));
vi.mock('react-native', () => {
  const React = require('react');
  return {
    View: (props: any) => React.createElement('div', null, props.children),
    FlatList: (props: any) => React.createElement('div', { 'data-nested-scroll': true, 'data-scroll-enabled': props.scrollEnabled }, props.data.map((item: any, index: number) => React.createElement(React.Fragment, { key: index }, props.renderItem({ item, index })))),
  };
});
vi.mock('../components/seelen-design', () => {
  const React = require('react');
  const host = (name: string) => (props: any) => React.createElement(name, null, props.children ?? props.title);
  return { Page: host('main'), Section: host('section'), Copy: host('p'), Heading: host('h2'), Label: host('label'), Button: host('button'), C: { gold: '#C9A267', hell: '#F4E6E2' } };
});
vi.mock('../lib/seelen-links', () => ({ SHOP: 'https://dieseelenplanerin.de/shop', openExternal: vi.fn() }));
import Screen from '../app/ritual-original/[id]';
import { RITUALE_2026 } from '../data/rituale-kalender';
import { CALENDAR_NOTICE_2027, displayOriginalRitualText } from '../lib/moon-calendar-2027';
const escape = (text: string) => renderToStaticMarkup(<span>{text}</span>).slice(6, -7);

describe('Ritualartikel mit einem einzigen Seiten-Scrollbereich', () => {
  it('enthält keine deaktivierte innere Liste, die Wischgesten über dem Text blockiert', () => {
    params.id = 'mai-5';
    const html = renderToStaticMarkup(<Screen />);
    expect(html).toContain('Erdungs-Ritual im Wald');
    expect(html).not.toContain('data-nested-scroll');
    expect(html.match(/<main>/g)).toHaveLength(1);
    expect(html).toContain('Zum Shop');
  });
  it.each(RITUALE_2026)('behält sämtliche Absätze, Materialien und den Abschluss von $id', ritual => {
    params.id = ritual.id;
    const html = renderToStaticMarkup(<Screen />);
    expect(html).toContain(escape(displayOriginalRitualText(ritual.titel)));
    for (const item of ritual.abschnitte) expect(html).toContain(escape(displayOriginalRitualText(item.text)));
    for (const item of ritual.materialien) expect(html).toContain(escape(displayOriginalRitualText(item)));
    if (ritual.affirmation) expect(html).toContain(escape(displayOriginalRitualText(ritual.affirmation)));
    expect(html).toContain(escape(CALENDAR_NOTICE_2027));
    expect(html).toContain('Zum Shop');
    expect(html).not.toContain('data-nested-scroll');
  });
  it('behält den sicheren Nicht-gefunden-Hinweis für unbekannte Ritualadressen', () => {
    params.id = 'nicht-vorhanden';
    const html = renderToStaticMarkup(<Screen />);
    expect(html).toContain('Dieses Ritual wurde nicht gefunden.');
    expect(html).not.toContain('Zum Shop');
  });
});
