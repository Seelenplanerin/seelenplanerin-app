import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
const script = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
function worker() {
  const handlers: Record<string, (e: any) => void> = {};
  const show = vi.fn().mockResolvedValue(undefined), open = vi.fn().mockResolvedValue(undefined), navigate = vi.fn().mockResolvedValue(undefined);
  const self = { location: { origin: 'https://app.dieseelenplanerin.de' }, registration: { showNotification: show }, clients: { matchAll: vi.fn().mockResolvedValue([]), openWindow: open }, addEventListener: (name: string, handler: any) => { handlers[name] = handler; }, skipWaiting: vi.fn() };
  vm.runInNewContext(script, { self, URL, Date, encodeURIComponent, caches: {} });
  return { handlers, self, show, open, navigate };
}
async function click(w: ReturnType<typeof worker>, data: unknown) {
  let pending: Promise<unknown> | undefined;
  w.handlers.notificationclick({ notification: { data, close: vi.fn() }, waitUntil: (p: Promise<unknown>) => { pending = p; } });
  await pending;
}
describe('Browser-Push öffnet genau heute', () => {
  it('übernimmt Impuls-Typ und datum aus dem echten verschachtelten Serverpayload', async () => {
    const w = worker(); let pending: any;
    w.handlers.push({ data: { json: () => ({ title: 'Dein Impuls für heute 🤍', body: 'Dein Wert hängt nicht an deiner Liste.', data: { type: 'tagesimpuls', date: '2027-01-13', url: '/' } }) }, waitUntil: (p: any) => { pending = p; } });
    await pending; expect(w.show).toHaveBeenCalledWith('Dein Impuls für heute 🤍', expect.objectContaining({ body: 'Dein Wert hängt nicht an deiner Liste.', data: expect.objectContaining({ type: 'tagesimpuls', date: '2027-01-13' }), tag: 'seelenplanerin-impuls-2027-01-13' }));
  });
  it('Kaltstart: öffnet Home am selben Ursprung, nie Calendly oder ein altes Impulsarchiv', async () => {
    const w = worker(); await click(w, { type: 'tagesimpuls', date: '2026-12-11', body: 'Alt', url: 'https://calendly.com/hallo-seelenplanerin/30min' });
    expect(w.open).toHaveBeenCalledWith('https://app.dieseelenplanerin.de/');
  });
  it('offene App: fokussiert und navigiert zum heutigen Home', async () => {
    const w = worker(); const client = { navigate: w.navigate, focus: vi.fn() as any }; client.focus.mockResolvedValue(client); w.self.clients.matchAll.mockResolvedValue([client] as any);
    await click(w, { type: 'tagesimpuls' }); expect(w.navigate).toHaveBeenCalledWith('https://app.dieseelenplanerin.de/'); expect(w.open).not.toHaveBeenCalled();
  });
  it('persönliche und Ritualnachrichten behalten ihren bisherigen Detailpfad', async () => {
    const w = worker(); await click(w, { type: 'moon_ritual', title: 'Vollmond', body: 'Heute ist Vollmond.' });
    expect(w.open).toHaveBeenCalledWith('https://www.app.dieseelenplanerin.de/nachrichten?title=Vollmond&body=Heute%20ist%20Vollmond.');
  });
});
