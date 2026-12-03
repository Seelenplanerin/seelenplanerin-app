import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import { isWebAssetPath, webRoutePolicy } from '../server/web-route-policy';

function request(path: string, method = 'GET') {
  const response = { setHeader: vi.fn(), redirect: vi.fn() };
  const next = vi.fn();
  webRoutePolicy({ path, method } as never, response as never, next);
  return { response, next };
}
describe('production routing before static output', () => {
  it.each(['/runen', '/runen/', '/runen.html', '/runen/index.html', '/runen/set/1', '/musik', '/aura', '/onboarding', '/favoriten', '/dev/theme-lab', '/unknown-web-path', '/not/a/real/page'])('redirects %s directly to Today', path => {
    const { response, next } = request(path);
    expect(response.redirect).toHaveBeenCalledWith(302, '/');
    expect(response.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    expect(next).not.toHaveBeenCalled();
  });
  it.each(['/', '/index.html', '/seelenplan', '/lara', '/ich', '/admin', '/community-premium', '/meditation', '/api/health', '/api/readiness', '/api/trpc/communityUsers.list', '/api/private-audio/1', '/healthz', '/assets/a.m4a', '/_expo/static/js/web/a.js', '/favicon.ico', '/manifest.json'])('preserves %s', path => {
    const { response, next } = request(path);
    expect(next).toHaveBeenCalledOnce();
    expect(response.redirect).not.toHaveBeenCalled();
  });
  it('redirects HEAD without creating a body or issuing API tickets', () => {
    expect(request('/unknown', 'HEAD').response.redirect).toHaveBeenCalledWith(302, '/');
    expect(request('/api/private-audio/1/ticket', 'HEAD').next).toHaveBeenCalledOnce();
  });
  it('leaves mutations to their existing route policies', () => {
    expect(request('/unknown', 'POST').next).toHaveBeenCalledOnce();
  });
  it('distinguishes static files from exported HTML bookmarks', () => {
    expect(isWebAssetPath('/meditation.html')).toBe(false);
    expect(isWebAssetPath('/assets/example.m4a')).toBe(true);
    expect(isWebAssetPath('/_expo/static/js/web/example.js')).toBe(true);
  });
  it('is installed in the actual API server before static routes and the preview gate', () => {
    const source = readFileSync(new URL('../server/_core/index.ts', import.meta.url), 'utf8');
    const at = source.indexOf('app.use(webRoutePolicy)');
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(source.indexOf('if (previewOnly)'));
    expect(at).toBeLessThan(source.indexOf('express.static('));
    expect(source).toContain('if (isWebAssetPath(req.path))');
  });
});
