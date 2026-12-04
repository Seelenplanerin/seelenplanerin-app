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
  return { View: host('div'), Text: host('span'), Pressable: host('button'), StyleSheet: { create: (x: unknown) => x } };
});
vi.mock('../lib/seelen-links', () => ({ openExternal: actions.open }));
vi.mock('../components/seelen-design', () => ({ C: { bordeaux: '#5B1626', wein: '#3E0E1A', rosa: '#E6CFCA', hell: '#F4E6E2', gold: '#C9A267' } }));
import { DailyImpulseCard } from '../components/daily-impulse';
import { getDailyImpulse } from '../shared/daily-impulses';
function nodes(element: any): any[] { if (!element || typeof element !== 'object') return []; return [element, ...React.Children.toArray(element.props?.children).flatMap(nodes)]; }

describe('Originalsatz ohne Kartenoptik nach letztem Nutzerwunsch', () => {
  it('11.12.: zeigt den Originalsatz und genau einen unveränderten Buchungsknopf', () => {
    const impulse = getDailyImpulse(new Date('2026-12-11T06:00:00Z'));
    const tree = DailyImpulseCard({ impulse });const html = renderToStaticMarkup(tree);
    expect(html).toContain(impulse.impulse);expect(html).toContain('Klarheitsgespräch buchen');
    expect(html).toContain('30 Minuten, kostenlos, persönlich mit mir');
    const buttons = nodes(tree).filter(x => x.props?.testID === 'daily-impulse-booking');
    expect(buttons).toHaveLength(1);buttons[0].props.onPress();
    expect(actions.open).toHaveBeenCalledWith('https://calendly.com/hallo-seelenplanerin/30min');
  });
  it('13.01.: zeigt die kleine Überschrift und den Satz, ohne Karte, Datum, Signatur oder Link', () => {
    const tree = DailyImpulseCard({ impulse: getDailyImpulse(new Date('2027-01-13T12:00:00Z')) });const html = renderToStaticMarkup(tree);
    expect(html).toContain('Dein Wert hängt nicht an deiner Liste.');
    expect(html).toContain('Dein Impuls für heute');
    expect(nodes(tree).filter(x => x.props?.testID === 'daily-impulse-label')).toHaveLength(1);
    expect(nodes(tree).filter(x => x.props?.testID === 'daily-impulse-sentence')).toHaveLength(1);
    expect(nodes(tree).filter(x => x.props?.testID === 'daily-impulse-booking')).toHaveLength(0);
    for (const item of ['<svg','<img','<a','daily-impulse-date','daily-impulse-signature','Lara ','border','background']) expect(html).not.toContain(item);
  });
  it('Seelenakademie-Einladungen behalten den Originalsatz und Buchungsknopf ohne Dekoration', () => {
    const impulse = getDailyImpulse(new Date('2026-12-18T12:00:00Z'));const html = renderToStaticMarkup(DailyImpulseCard({ impulse }));
    expect(html).toContain(impulse.impulse);expect(html).toContain('Klarheitsgespräch buchen');expect(html).not.toContain('<svg');
  });
  it('verwendet zentrierten Text ohne Flächenrahmen und ein ausreichend großes Touchziel', () => {
    const tree = DailyImpulseCard({ impulse: getDailyImpulse(new Date('2026-12-11T06:00:00Z')) });
    expect(tree.props.style.backgroundColor).toBeUndefined();expect(tree.props.style.borderWidth).toBeUndefined();
    const sentence = nodes(tree).find(x => x.props?.testID === 'daily-impulse-sentence');
    expect(sentence.props.style.textAlign).toBe('center');expect(sentence.props.style.fontFamily).toBe('CormorantGaramond');
    const button = nodes(tree).find(x => x.props?.testID === 'daily-impulse-booking');
    expect(button.props.style({ pressed: false })[0].minHeight).toBeGreaterThanOrEqual(44);
  });
});
