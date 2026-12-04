import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const host = vi.hoisted(() => ({ os: 'ios', effects: [] as Array<() => void | (() => void)>, state: vi.fn(), remove: vi.fn(), resume: null as null | ((state: string) => void) }));
vi.mock('react', () => ({ useState: (initial: unknown) => [initial, host.state], useEffect: (fn: () => void | (() => void)) => host.effects.push(fn) }));
vi.mock('react-native', () => ({ Platform: { get OS() { return host.os; } }, AppState: { addEventListener: (_: string, cb: (state: string) => void) => { host.resume = cb; return { remove: host.remove }; } } }));
import { useDailyImpulse } from '../lib/use-daily-impulse';
let cleanup: (() => void) | undefined;
function mount() { const initial = useDailyImpulse(); cleanup = host.effects[0]() as () => void; return initial; }
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-10T22:59:59.900Z')); vi.clearAllMocks(); host.effects = []; host.os = 'ios'; host.resume = null; vi.stubGlobal('window', globalThis); });
afterEach(() => { cleanup?.(); cleanup = undefined; vi.clearAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals(); });
describe('Datumsgenauer, nativer Start ohne Browser-APIs', () => {
  it.each(['ios', 'android'])('%s: startet ohne DOM-Listener und bleibt SSR-stabil', os => {
    host.os = os; expect(mount()).toBeNull(); expect(host.state).toHaveBeenLastCalledWith(expect.objectContaining({ date: '2026-12-10' }));
  });
  it('wechselt an Mitternacht ohne Klick auf den 11.12.-Einladungsimpuls', async () => {
    mount(); await vi.advanceTimersByTimeAsync(121);
    expect(host.state).toHaveBeenLastCalledWith(expect.objectContaining({ date: '2026-12-11', type: 'seelenklang', link: 'https://calendly.com/hallo-seelenplanerin/30min' }));
  });
  it('bleibt bis 23:59 sichtbar und holt nach Hintergrundphase den heutigen Tag', () => {
    mount(); vi.setSystemTime(new Date('2027-01-13T22:59:59Z')); host.resume?.('active');
    expect(host.state).toHaveBeenLastCalledWith(expect.objectContaining({ date: '2027-01-13', impulse: 'Dein Wert hängt nicht an deiner Liste.' }));
  });
  it('entfernt beim Unmount Timer und AppState ohne Startabsturz', () => {
    mount(); cleanup?.(); cleanup = undefined; expect(vi.getTimerCount()).toBe(0); expect(host.remove).toHaveBeenCalledOnce();
  });
  it('Web: fügt Focus/Pageshow symmetrisch hinzu und entfernt sie', () => {
    host.os = 'web'; const browser = { addEventListener: vi.fn(), removeEventListener: vi.fn() }; vi.stubGlobal('window', browser);
    mount(); expect(browser.addEventListener).toHaveBeenCalledTimes(2); cleanup?.(); cleanup = undefined;
    expect(browser.removeEventListener.mock.calls).toEqual(browser.addEventListener.mock.calls);
  });
  it('unvollständige Browser-Hosts sind sicher', () => {
    host.os = 'web'; const add = vi.fn(); vi.stubGlobal('window', { addEventListener: add }); expect(mount()).toBeNull(); expect(add).not.toHaveBeenCalled();
  });
});
