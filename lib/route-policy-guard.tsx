import React, { type ReactNode } from 'react';
import { Platform } from 'react-native';
import { Redirect, usePathname } from 'expo-router';
import Head from 'expo-router/head';
import { HOME_ROUTE, routeRedirect } from './route-policy';

/** No legacy component is rendered, including during Expo's static HTML export. */
export function TodayRouteFallback() {
  return <>
    {Platform.OS === 'web' && <>
      <Head>
        <meta httpEquiv="refresh" content="0;url=/" />
        <meta name="robots" content="noindex, nofollow" />
        <title>Weiter zu Heute · Die Seelenplanerin</title>
      </Head>
      <a href="/" aria-label="Weiter zu Heute">Weiter zu Heute</a>
    </>}
    <Redirect href={HOME_ROUTE} />
  </>;
}

/** Use as Stack.screenLayout so the root navigator stays mounted for Redirect. */
export function RoutePolicyGuard({ children, screenPath }: { children: ReactNode; screenPath?: string }) {
  const pathname = usePathname();
  const blockedScreen = screenPath && screenPath !== '(tabs)' && routeRedirect('/' + screenPath);
  if (blockedScreen || routeRedirect(pathname)) return <TodayRouteFallback />;
  return <>{children}</>;
}
