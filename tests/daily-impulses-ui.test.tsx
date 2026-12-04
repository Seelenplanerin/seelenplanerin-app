import React from 'react';
const { renderToStaticMarkup } = require('react-dom/server') as { renderToStaticMarkup: (element: React.ReactNode) => string };
import { describe, expect, it, vi } from 'vitest';
const actions = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock('react-native', () => {
  const React = require('react');
  const host = (tag: string) => (props: any) => {
    let style = typeof props.style === 'function' ? props.style({ pressed: false }) : props.style;
    if (Array.isArray(style)) style = Object.assign({}, ...style);
    return React.createElement(tag, { 'data-testid': props.testID, style }, props.children);
  };
  return { View: host('div'), Text: host('span'), Pressable: host('button'), StyleSheet: { create: (x: unknown) => x, absoluteFill: {} } };
});
vi.mock('react-native-svg', () => ({ default: 'svg', Defs: 'defs', RadialGradient: 'radialGradient', Rect: 'rect', Stop: 'stop' }));
vi.mock('../lib/seelen-links', () => ({ openExternal: actions.open }));
vi.mock('../components/seelen-design', () => ({ C: { bordeaux: '#5B1626', wein: '#3E0E1A', rosa: '#E6CFCA', hell: '#F4E6E2', gold: '#C9A267' } }));
import { DailyImpulseCard } from '../components/daily-impulse';
import { getDailyImpulse } from '../shared/daily-impulses';
function nodes(element: any): any[] { if (!element || typeof element !== 'object') return []; return [element, ...React.Children.toArray(element.props?.children).flatMap(nodes)]; }

describe('Originaltext als echte App-Komponente', () => {
  it('11.12.: zeigt Seelenklang, den Originalsatz und genau einen Knopf statt Lara', () => {
    const impulse = getDailyImpulse(new Date('2026-12-11T06:00:00Z'));
    const tree = DailyImpulseCard({ impulse }); const html = renderToStaticMarkup(tree);
    expect(html).toContain(impulse.impulse); expect(html).toContain('Seelenklang');
    expect(html).toContain('FREITAG, 11. DEZEMBER'); expect(html).toContain('Klarheitsgespräch buchen');
    expect(html).toContain('30 Minuten, kostenlos, persönlich mit mir');
    expect(html).not.toContain('daily-impulse-signature');
    const buttons = nodes(tree).filter(x => x.props?.testID === 'daily-impulse-booking');
    expect(buttons).toHaveLength(1); buttons[0].props.onPress();
    expect(actions.open).toHaveBeenCalledWith('https://calendly.com/hallo-seelenplanerin/30min');
  });
  it('13.01.: zeigt nur den Satz und Lara mit goldenem Herz, keinen Knopf und keinen Link', () => {
    const impulse = getDailyImpulse(new Date('2027-01-13T12:00:00Z'));
    const tree = DailyImpulseCard({ impulse }); const html = renderToStaticMarkup(tree);
    expect(html).toContain('MITTWOCH, 13. JANUAR'); expect(html).toContain('Dein Wert hängt nicht an deiner Liste.');
    expect(html).toContain('Dein Impuls'); expect(html).toContain('Lara '); expect(html).toContain('♡');
    expect(nodes(tree).filter(x => x.props?.testID === 'daily-impulse-booking')).toHaveLength(0);
    expect(html).not.toContain('<img'); expect(html).not.toContain('<a');
  });
  it('Seelenakademie-Einladungen tragen die richtige Überschrift', () => {
    const html = renderToStaticMarkup(DailyImpulseCard({ impulse: getDailyImpulse(new Date('2026-12-18T12:00:00Z')) }));
    expect(html).toContain('Seelenakademie'); expect(html).toContain('Klarheitsgespräch buchen');
  });
  it('bleibt kompakt ohne erzwungene Kartenhöhe und mit gut bedienbarem Buchungsknopf', () => {
    const tree = DailyImpulseCard({ impulse: getDailyImpulse(new Date('2026-12-11T06:00:00Z')) });
    expect(tree.props.children.props.children[1].props.style.minHeight).toBeUndefined();
    const sentence = nodes(tree).find(x => x.props?.testID === 'daily-impulse-sentence');
    expect(sentence.props.style.fontSize).toBe(23);
    const button = nodes(tree).find(x => x.props?.testID === 'daily-impulse-booking');
    expect(button.props.style({ pressed: false })[0].minHeight).toBeGreaterThanOrEqual(44);
  });
});
