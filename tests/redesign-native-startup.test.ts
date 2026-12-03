import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({
  os: 'ios', effects: [] as Array<() => void | (() => void)>,
  onState: null as null | ((state: string) => void),
  remove: vi.fn(), setState: vi.fn(),
}));
vi.mock('react', () => ({
  useCallback: (fn: unknown) => fn,
  useEffect: (fn: () => void | (() => void)) => { native.effects.push(fn); },
  useRef: (current: unknown) => ({ current }),
  useState: (initial: unknown) => [typeof initial === 'function' ? initial() : initial, native.setState],
}));
vi.mock('react-native', () => ({
  Platform: { get OS() { return native.os; } },
  AppState: { addEventListener: vi.fn((_event: string, fn: (state: string) => void) => {
    native.onState = fn; return { remove: native.remove };
  }) },
}));
vi.mock('../constants/oauth', () => ({ getApiBaseUrl: () => 'https://api.example.test' }));
import { usePublicMeditations } from '../lib/public-meditations';

let cleanups: Array<() => void> = [];
function mount() {
  const result = usePublicMeditations();
  cleanups = native.effects.map(effect => effect()).filter((fn): fn is () => void => typeof fn === 'function');
  return result;
}
function unmount() { for (const cleanup of cleanups.splice(0).reverse()) cleanup(); }

beforeEach(() => {
  native.effects = []; native.onState = null; native.os = 'ios';
  vi.clearAllMocks(); vi.useFakeTimers();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('document', undefined);
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ result: { data: { json: [] } } }) }));
});
afterEach(async () => { unmount(); await Promise.resolve(); await Promise.resolve(); vi.clearAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('Native Home-Mount: RN window = global ohne DOM-Listener', () => {
  it('reproduziert den ursprünglichen Startfehler exakt', () => {
    expect(typeof window).not.toBe('undefined');
    expect(() => { if (typeof window !== 'undefined') window.addEventListener('focus', () => {}); }).toThrow(TypeError);
  });
  it.each(['ios', 'android'])('%s: führt beide echten Hook-Effects ohne Browser-API und ohne Startfehler aus', os => {
    native.os = os;
    expect(() => mount()).not.toThrow();
    expect(native.effects).toHaveLength(2);
    expect(native.onState).toBeTypeOf('function');
    expect(fetch).toHaveBeenCalledOnce();
    expect(native.setState).toHaveBeenCalledWith(expect.any(Date));
  });
  it.each(['ios', 'android'])('%s: native Wiederaufnahme aktualisiert den Tag weiterhin', os => {
    native.os = os; const result = mount(); native.setState.mockClear();
    native.onState?.('background'); expect(native.setState).not.toHaveBeenCalled();
    native.onState?.('active'); expect(native.setState).toHaveBeenCalledWith(expect.any(Date));
    expect(result.items.map(item => item.title)).toEqual(['Mut zur Veränderung', 'Selbstliebe']);
    expect(result.dailyMeditation).toBeDefined();
  });
  it.each(['ios', 'android'])('%s: Unmount entfernt AppState und alle Timer ohne DOM-API-Fehler', async os => {
    native.os = os; mount(); expect(() => unmount()).not.toThrow();
    await vi.advanceTimersByTimeAsync(0);
    expect(native.remove).toHaveBeenCalledOnce(); expect(vi.getTimerCount()).toBe(0);
  });
  it.each(['ios', 'android'])('%s: selbst vorhandene DOM-artige Objekte dürfen nativ nicht verwendet werden', os => {
    native.os = os;
    const add = vi.fn(() => { throw new Error('DOM must not run on native'); });
    const remove = vi.fn(() => { throw new Error('DOM must not run on native'); });
    vi.stubGlobal('window', { addEventListener: add, removeEventListener: remove });
    vi.stubGlobal('document', { addEventListener: add, removeEventListener: remove });
    expect(() => mount()).not.toThrow(); expect(() => unmount()).not.toThrow();
    expect(add).not.toHaveBeenCalled(); expect(remove).not.toHaveBeenCalled();
  });
});

describe('Web bleibt funktional, SSR und eingeschränkte Hosts bleiben sicher', () => {
  it('Web: registriert und entfernt dieselben Focus-/Visibility-Callbacks', () => {
    native.os = 'web';
    const w = { addEventListener: vi.fn(), removeEventListener: vi.fn() };
    const d = { addEventListener: vi.fn(), removeEventListener: vi.fn(), visibilityState: 'visible' };
    vi.stubGlobal('window', w); vi.stubGlobal('document', d); mount();
    const focus = w.addEventListener.mock.calls[0]; const visible = d.addEventListener.mock.calls[0];
    expect(focus[0]).toBe('focus'); expect(visible[0]).toBe('visibilitychange');
    native.setState.mockClear(); focus[1](); visible[1]();
    expect(native.setState).toHaveBeenCalledTimes(2);
    d.visibilityState = 'hidden'; visible[1](); expect(native.setState).toHaveBeenCalledTimes(2);
    unmount(); expect(w.removeEventListener).toHaveBeenCalledWith(...focus);
    expect(d.removeEventListener).toHaveBeenCalledWith(...visible);
  });
  it('SSR: kein window/document erforderlich', () => {
    native.os = 'web'; vi.stubGlobal('window', undefined);
    expect(() => mount()).not.toThrow(); expect(() => unmount()).not.toThrow();
  });
  it('Web mit unvollständiger DOM-API: registriert keine unsicher entfernbaren Listener', () => {
    native.os = 'web'; const add = vi.fn();
    vi.stubGlobal('window', { addEventListener: add }); vi.stubGlobal('document', {});
    expect(() => mount()).not.toThrow(); expect(() => unmount()).not.toThrow(); expect(add).not.toHaveBeenCalled();
  });
});
