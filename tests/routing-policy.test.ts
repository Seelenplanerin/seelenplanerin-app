import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';
import { HOME_ROUTE, ROUTE_POLICY, isAllowedRoute, isHiddenLegacyRoute, normalizeRoutePath, routeRedirect } from '../lib/route-policy';

const read = (file: string) => fs.readFileSync(path.resolve(file), 'utf8');
describe('Zentrale Route-Policy', () => {
  it.each(ROUTE_POLICY.allowedExact)('erlaubt die benötigte Route %s', route => {
    expect(isAllowedRoute(route)).toBe(true); expect(routeRedirect(route)).toBeNull();
  });
  it.each(ROUTE_POLICY.hiddenRoots)('verbirgt Altbereich %s samt Kindrouten', route => {
    expect(isHiddenLegacyRoute(route)).toBe(true);
    for (const variant of [route, route + '/', route + '.html', route + '/detail', '/(tabs)' + route]) {
      expect(routeRedirect(variant)).toBe(HOME_ROUTE);
    }
  });
  it.each(['/runen/set/123', '/content/meditation-1', '/runen/set/[id]', '/content/[id]', '/(tabs)/runen', '/(tabs)/raunaechte', '/runen/set/1?from=old#result', '/%72unen'])('sperrt direkten Altlink %s', route => {
    expect(routeRedirect(route)).toBe('/');
  });
  it.each(['/angebot/klang', '/angebot/akademie', '/angebot/table', '/ritual-original/vollmond', '/rituale/vollmond', '/(tabs)/mond', '/(tabs)/rituale', '/(tabs)/journal', '/(tabs)/community', '/community-premium?token=keep', '/journal/index', '/(tabs)/index.html', '/oauth/callback?code=keep'])('erhält aktiven oder geschützten Direktlink %s', route => {
    expect(routeRedirect(route)).toBeNull();
  });
  it.each(['/unbekannt', '/admin/unbekannt', '/seelenjournal-unbekannt', '/angebot/a/b', '/community/unbekannt', '/_sitemap', '/+not-found', '/%ZZ', '/../admin', 'https://example.org/admin'])('leitet unbekannt/ungültig %s nach Heute', route => {
    expect(routeRedirect(route)).toBe('/');
  });
  it('normalisiert Gruppen und Exportpfade ohne Query-Werte zu verlieren oder zu prüfen', () => {
    expect(normalizeRoutePath('/(tabs)/journal/index.html?token=anything#anchor')).toBe('/journal');
    expect(normalizeRoutePath('/')).toBe('/');
  });
  it('deckt alle vorhandenen Routendateien bewusst ab', () => {
    const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap(item => item.isDirectory() ? walk(path.join(dir, item.name)) : [path.join(dir, item.name)]);
    const routes = walk('app').filter(file => file.endsWith('.tsx') && !/\/(?:_layout|_sitemap|\+not-found)\.tsx$/.test(file));
    for (const file of routes) {
      const route = normalizeRoutePath('/' + file.replace(/^app\//, '').replace(/\.tsx$/, ''));
      expect(isAllowedRoute(route) || isHiddenLegacyRoute(route), file).toBe(true);
    }
  });
  it('bewahrt Admin bytegleich und fragt Push weiterhin nicht am Start an', () => {
    expect(createHash('sha256').update(fs.readFileSync('app/admin.tsx')).digest('hex')).toBe(read('tests/fixtures/admin-original.sha256').trim());
    expect(read('app/_layout.tsx')).not.toContain('registerPushTokenWithServer');
    expect(read('app/_layout.tsx')).not.toContain('<WebPushPrompt');
    expect(read('app/_layout.tsx')).toContain('screenLayout=');
    expect(read('app/(tabs)/_layout.tsx')).toContain('screenLayout=');
    expect(read('app/+not-found.tsx')).toContain('TodayRouteFallback');
    expect(read('app/+not-found.tsx')).not.toContain('UnmatchedRoute');
  });
});

describe('Statischer Vorschau-Server: Redirects, Asset-MIME und Audio-Ranges', () => {
  let server: ChildProcess; let temp: string; let origin: string;
  beforeAll(async () => {
    temp = fs.mkdtempSync(path.join(os.tmpdir(), 'seelen-routing-test-'));
    const output = path.join(temp, 'web-dist'); fs.mkdirSync(output);
    for (const [name, content] of Object.entries({ 'index.html': 'Heute-Test', 'lara.html': 'Lara-Test', 'community.html': 'Login-Test', 'admin.html': 'Admin-Test', 'runen.html': 'VERBORGENER-INHALT', 'runen/set/123.html': 'VERBORGENE-DETAILS', 'content/alt.html': 'ALTCOTENT', 'assets/meditation.m4a': '0123456789', '_expo/static/js/web/app.js': 'console.log("ok")' })) {
      const target = path.join(output, name); fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, content);
    }
    server = spawn(process.execPath, [path.resolve('scripts/dev-static-preview.mjs')], { cwd: temp, env: { ...process.env, EXPO_PORT: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
    // An ephemeral port avoids collisions with other agents or existing preview servers.
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Testserver startet nicht')), 10000);
      server.once('error', reject);
      server.stdout!.once('data', data => { const match = String(data).match(/Port (\d+)/); if (!match || match[1] === '0') { reject(new Error('Server meldet keinen verwendbaren Port')); return; } origin = 'http://127.0.0.1:' + match[1]; clearTimeout(timer); resolve(); });
    });
  });
  afterAll(async () => { if (server && server.exitCode === null) { await new Promise<void>(resolve => { server.once('exit', () => resolve()); server.kill(); }); } /* Temporary fixture files are retained; no user/project data is deleted. */ });
  it.each(['/runen', '/runen.html', '/(tabs)/runen', '/runen/set/123', '/content/alt', '/aura', '/musik', '/favoriten', '/raunaechte', '/heilstein-quiz', '/unbekannt', '/_sitemap'])('antwortet auf %s mit echtem 302 nach Heute ohne Altinhalt', async route => {
    const response = await fetch(origin + route, { redirect: 'manual' });
    expect(response.status).toBe(302); expect(response.headers.get('location')).toBe('/'); expect(await response.text()).not.toContain('VERBORGEN');
  });
  it.each([['/', 'Heute-Test'], ['/lara', 'Lara-Test'], ['/community', 'Login-Test'], ['/admin', 'Admin-Test']])('erhält erlaubte HTML-Route %s', async (route, body) => {
    const response = await fetch(origin + route); expect(response.status).toBe(200); expect(await response.text()).toBe(body);
  });
  it('liefert für fehlende dynamische Exportdateien nur erlaubten Heute-HTML-Fallback', async () => {
    expect(await (await fetch(origin + '/angebot/klang')).text()).toBe('Heute-Test');
  });
  it.each(['/_expo/missing.js', '/assets/missing.m4a', '/missing.png'])('liefert Asset-404 statt HTML für %s', async route => {
    const response = await fetch(origin + route); expect(response.status).toBe(404); expect(response.headers.get('content-type')).not.toContain('text/html');
  });
  it('sendet JavaScript mit passender MIME und nosniff', async () => {
    const response = await fetch(origin + '/_expo/static/js/web/app.js'); expect(response.status).toBe(200); expect(response.headers.get('content-type')).toContain('text/javascript'); expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  });
  it.each([['bytes=2-5', '2345', 'bytes 2-5/10'], ['bytes=7-', '789', 'bytes 7-9/10'], ['bytes=-3', '789', 'bytes 7-9/10']])('unterstützt M4A-Range %s', async (range, body, contentRange) => {
    const response = await fetch(origin + '/assets/meditation.m4a', { headers: { Range: range } });
    expect(response.status).toBe(206); expect(response.headers.get('content-type')).toBe('audio/mp4'); expect(response.headers.get('accept-ranges')).toBe('bytes'); expect(response.headers.get('content-range')).toBe(contentRange); expect(await response.text()).toBe(body);
  });
  it.each(['bytes=10-', 'bytes=6-3', 'bytes=-0', 'bytes=0-1,4-5', 'bytes=-'])('lehnt ungültige Range %s mit 416 ab', async range => {
    const response = await fetch(origin + '/assets/meditation.m4a', { headers: { Range: range } }); expect(response.status).toBe(416); expect(response.headers.get('content-range')).toBe('bytes */10');
  });
  it('beantwortet Audio-HEAD ohne Body mit vollständiger Dateilänge', async () => {
    const response = await fetch(origin + '/assets/meditation.m4a', { method: 'HEAD' }); expect(response.status).toBe(200); expect(response.headers.get('content-length')).toBe('10'); expect(await response.text()).toBe('');
  });
  it('beantwortet versteckte HEAD-Links mit Redirect und ohne Body', async () => {
    const response = await fetch(origin + '/runen', { method: 'HEAD', redirect: 'manual' }); expect(response.status).toBe(302); expect(response.headers.get('location')).toBe('/'); expect(await response.text()).toBe('');
  });
  it('meldet fehlenden Heute-Export ehrlich mit 503', async () => {
    fs.renameSync(path.join(temp, 'web-dist/index.html'), path.join(temp, 'web-dist/index.backup.html'));
    expect((await fetch(origin + '/unbekannt')).status).toBe(503);
    expect((await fetch(origin + '/lara')).status).toBe(200);
  });
});
