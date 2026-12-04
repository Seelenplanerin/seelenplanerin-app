import { beforeEach, describe, expect, it, vi } from 'vitest';
beforeEach(() => vi.resetModules());
describe('Impuls-Klicknavigation', () => {
  it('erkennt ausschließlich aktuelle und alte Morgenimpulse', async () => {
    const { isDailyImpulseNotification: isImpulse } = await import('../lib/impulse-notification-navigation');
    expect(isImpulse({ type: 'tagesimpuls' })).toBe(true); expect(isImpulse({ type: 'morgenimpuls' })).toBe(true);
    expect(isImpulse({ type: 'moon' })).toBe(false); expect(isImpulse(null)).toBe(false);
  });
  it('behält den Kaltstart-Klick bis die Root-Navigation bereit ist', async () => {
    const { queueDailyImpulseNavigation: queue, setDailyImpulseNavigator: ready } = await import('../lib/impulse-notification-navigation');
    const navigate = vi.fn(), clear = vi.fn(); queue('request:default', clear); expect(clear).not.toHaveBeenCalled();
    ready(navigate); expect(navigate).toHaveBeenCalledWith('request:default'); expect(clear).toHaveBeenCalledOnce();
  });
  it('Listener und Kaltstart lösen denselben Klick nicht doppelt aus', async () => {
    const { queueDailyImpulseNavigation: queue, setDailyImpulseNavigator: ready } = await import('../lib/impulse-notification-navigation');
    const navigate = vi.fn(), clear = vi.fn(); queue('request:default', clear); queue('request:default', clear); ready(navigate); queue('request:default', clear);
    expect(navigate).toHaveBeenCalledOnce(); expect(clear).toHaveBeenCalledOnce();
  });
  it('ein weiterer echter Impuls-Klick setzt die Startseite erneut nach oben', async () => {
    const { queueDailyImpulseNavigation: queue, setDailyImpulseNavigator: ready } = await import('../lib/impulse-notification-navigation');
    const navigate = vi.fn(); ready(navigate); queue('first'); queue('second'); expect(navigate).toHaveBeenCalledTimes(2);
  });
});
