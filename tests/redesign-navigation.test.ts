import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';
const read = (file: string) => fs.readFileSync(path.resolve(file), 'utf8');
describe('Vorschau ohne Veröffentlichung und ohne Startabfrage', () => {
  it('behält den eigentlichen Adminbereich bytegleich bei', () => {
    expect(createHash('sha256').update(read('app/admin.tsx')).digest('hex')).toBe(read('tests/fixtures/admin-original.sha256').trim());
  });
  it('zeigt nur die vier bestellten Hauptbereiche', () => {
    const source = read('app/(tabs)/_layout.tsx');
    expect(source).toContain("name: 'index', label: 'Heute'");
    expect(source).toContain("name: 'seelenplan', label: 'Seelenplan'");
    expect(source).toContain("name: 'lara', label: 'Mit Lara'");
    expect(source).toContain("name: 'ich', label: 'Ich'");
    expect(source).toContain('href: null');
  });
  it('fragt Push weder beim Appstart noch beim Mitgliederlogin an', () => {
    expect(read('app/_layout.tsx')).not.toContain('registerPushTokenWithServer');
    expect(read('app/_layout.tsx')).not.toContain('<WebPushPrompt');
    expect(read('app/(tabs)/community.tsx')).not.toContain('registerPushTokenWithServer');
    expect(read('app/benachrichtigungen.tsx')).toContain('requestNotificationPermissions()');
  });
  it('verbirgt die alte Zeitslotbuchung und Akademieansicht ohne die Quellen zu verlieren', () => {
    expect(read('app/buchen/index.tsx')).not.toContain('TIME_SLOTS');
    expect(read('app/buchen/index.tsx')).toContain('openExternal(APPOINTMENT)');
    expect(read('legacy/redesign-2026-12/app/buchen/index.tsx')).toContain('TIME_SLOTS');
    expect(read('app/seelenakademie.tsx')).toContain('/angebot/akademie');
    expect(read('app/kerzen-quiz.tsx')).not.toContain('heilt alte Herzwunden');
    expect(read('app/kerzen-quiz.tsx')).toContain('Er steht für Liebe, Sanftheit und ein offenes Herz.');
  });
});
describe('Direkte statische Vorschauseiten', () => {
  let server: ChildProcess;
  let temp: string;
  const origin = 'http://127.0.0.1:19081';
  beforeAll(async () => {
    temp = fs.mkdtempSync(path.join(os.tmpdir(), 'seelen-preview-test-'));
    fs.mkdirSync(path.join(temp, 'web-dist'));
    fs.writeFileSync(path.join(temp, 'web-dist/index.html'), 'Heute-Test');
    fs.writeFileSync(path.join(temp, 'web-dist/lara.html'), 'Lara-Test');
    server = spawn(process.execPath, [path.resolve('scripts/dev-static-preview.mjs')], { cwd: temp, env: { ...process.env, EXPO_PORT: '19081' }, stdio: ['ignore', 'pipe', 'pipe'] });
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Vorschau-Testserver startet nicht')), 5000);
      server.once('error', reject);
      server.stdout!.once('data', () => { clearTimeout(timer); resolve(); });
    });
  });
  afterAll(() => { server?.kill(); if (temp) fs.rmSync(temp, { recursive: true, force: true }); });
  it('liefert bei direktem Aufruf die passende HTML-Seite statt der Startseite', async () => {
    const response = await fetch(origin + '/lara');
    expect(response.status).toBe(200); expect(await response.text()).toBe('Lara-Test');
    expect(await (await fetch(origin + '/')).text()).toBe('Heute-Test');
  });
  it('überlebt einen fehlenden Export mit ehrlicher 503-Antwort', async () => {
    fs.renameSync(path.join(temp, 'web-dist/index.html'), path.join(temp, 'web-dist/index.backup.html'));
    const response = await fetch(origin + '/unbekannt');
    expect(response.status).toBe(503);
    expect((await fetch(origin + '/lara')).status).toBe(200);
  });
});
