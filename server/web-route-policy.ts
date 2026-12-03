import type { RequestHandler } from 'express';
import { HOME_ROUTE, isHiddenLegacyRoute, routeRedirect } from '../lib/route-policy';

/** Real files bypass page routing, but exported .html bookmarks remain page routes. */
export function isWebAssetPath(pathname: string): boolean {
  return !/\.html$/i.test(pathname) && (
    /^\/(?:assets|_expo)\//.test(pathname) ||
    /\.(?:css|ico|jpe?g|js|json|map|mp3|m4a|mp4|aac|wav|ogg|png|svg|webp|woff2?|ttf|wasm|txt|webmanifest)$/i.test(pathname)
  );
}

/** Run before express.static: otherwise old exported directories emit 301/HTML,
 * and unknown paths hydrate Today's HTML as a different Expo route (React #418).
 * APIs retain their independent default-deny policy; health probes stay available.
 */
export const webRoutePolicy: RequestHandler = (req, res, next) => {
  if (!['GET', 'HEAD'].includes(req.method) || /^\/api(?:\/|$)/.test(req.path) || req.path === '/healthz') return next();
  if (isHiddenLegacyRoute(req.path) || (!isWebAssetPath(req.path) && routeRedirect(req.path))) {
    res.setHeader('Cache-Control', 'no-store');
    res.redirect(302, HOME_ROUTE);
    return;
  }
  next();
};
