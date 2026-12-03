import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { isHiddenLegacyRoute, normalizeRoutePath } from '../lib/route-policy';

// Optional, explicit artifact input: never builds, connects to APIs, or modifies a live export.
const exportRoot = process.env.ROUTING_EXPORT_DIR;
const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap(item => item.isDirectory() ? walk(path.join(dir, item.name)) : [path.join(dir, item.name)]);
const routeFor = (file: string) => normalizeRoutePath('/' + path.relative(exportRoot!, file).replace(/\\/g, '/'));
const htmlText = (html: string) => html.replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const hiddenFiles = exportRoot ? walk(exportRoot).filter(file => file.endsWith('.html') && (isHiddenLegacyRoute(routeFor(file)) || ['/+not-found', '/_sitemap'].includes(routeFor(file)))) : [];

describe.skipIf(!exportRoot)('Tatsächlicher Expo-Export enthält keine verborgenen Altinhalte', () => {
  it('hat alle erwarteten ausgeblendeten Routentypen exportiert', () => {
    for (const expected of ['/runen', '/runen/set/[id]', '/content/[id]', '/aura', '/musik', '/favoriten', '/raunaechte', '/runen-quiz', '/+not-found']) {
      expect(hiddenFiles.some(file => routeFor(file) === expected), expected).toBe(true);
    }
  });
  it.each(hiddenFiles)('rendert nur Heute-Fallback in %s', file => {
    const html = fs.readFileSync(file, 'utf8');
    expect(html).toContain('content="0;url=/"');
    expect(html).toContain('href="/"');
    const text = htmlText(html).replace('Weiter zu Heute · Die Seelenplanerin', '').replaceAll('Weiter zu Heute', '').trim();
    expect(text).toBe('');
    expect(htmlText(html)).not.toContain('Unmatched');
  });
  it.each(['/community', '/community-premium', '/mond', '/rituale', '/journal', '/angebot/klang', '/admin', '/seelenjournal-login', '/oauth/callback', '/meditation'])('blockiert erforderliche Seite %s nicht', route => {
    expect(fs.readFileSync(path.join(exportRoot!, route + '.html'), 'utf8')).not.toContain('content="0;url=/"');
  });
});
