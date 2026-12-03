import policy from '../shared/route-policy.json';

/** Keep this data shared with the dependency-free static preview server. */
export const ROUTE_POLICY = policy;
export const HOME_ROUTE = '/' as const;

/** Accept Expo group URLs and exported .html/index.html deep links as well. */
export function normalizeRoutePath(input: string): string {
  let pathname = input.split(/[?#]/, 1)[0];
  try { pathname = decodeURIComponent(pathname); } catch { return '/__invalid_route__'; }
  if (!pathname.startsWith('/') || pathname.includes('\\') || pathname.includes('\0')) return '/__invalid_route__';
  const segments = pathname.split('/').filter(Boolean).filter(segment => !/^\([^/]+\)$/.test(segment));
  if (segments.some(segment => segment === '.' || segment === '..')) return '/__invalid_route__';
  pathname = '/' + segments.join('/');
  pathname = pathname.replace(/\.html$/, '').replace(/\/index$/, '');
  return pathname || '/';
}

export function isAllowedRoute(input: string): boolean {
  const pathname = normalizeRoutePath(input);
  if (policy.allowedExact.includes(pathname)) return true;
  return policy.allowedDynamic.some(template => {
    const expected = template.split('/');
    const actual = pathname.split('/');
    return expected.length === actual.length && expected.every((segment, i) =>
      /^\[[^/]+\]$/.test(segment) ? !!actual[i] : segment === actual[i]);
  });
}

export function isHiddenLegacyRoute(input: string): boolean {
  const pathname = normalizeRoutePath(input);
  return policy.hiddenRoots.some(root => pathname === root || pathname.startsWith(root + '/'));
}

/** Unknown routes fail closed too; never use a broad member/admin prefix allowlist. */
export function routeRedirect(input: string): typeof HOME_ROUTE | null {
  return isAllowedRoute(input) ? null : HOME_ROUTE;
}
