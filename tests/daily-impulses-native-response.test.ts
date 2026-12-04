import { createRequire } from 'node:module';
import type { Notification, NotificationResponse } from 'expo-notifications';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  platform: { OS: 'ios' },
  setNotificationHandler: vi.fn(),
  addNotificationReceivedListener: vi.fn(),
  addNotificationResponseReceivedListener: vi.fn(),
  removeReceived: vi.fn(),
  removeResponse: vi.fn(),
  getLastNotificationResponseAsync: vi.fn(),
  clearLastNotificationResponseAsync: vi.fn(),
  getAllScheduledNotificationsAsync: vi.fn(),
  cancelScheduledNotificationAsync: vi.fn(),
  cancelAllScheduledNotificationsAsync: vi.fn(),
  scheduleNotificationAsync: vi.fn(),
  getPermissionsAsync: vi.fn(),
  requestPermissionsAsync: vi.fn(),
  getExpoPushTokenAsync: vi.fn(),
  setNotificationChannelAsync: vi.fn(),
  getItem: vi.fn(),
  setItem: vi.fn(),
  getApiBaseUrl: vi.fn(),
  findOwnedUrl: vi.fn(),
  openOwnedUrl: vi.fn(),
  saveNachricht: vi.fn(),
  routerPush: vi.fn(),
  isDailyImpulse: vi.fn(),
  queueDailyImpulse: vi.fn<(id: string, consumed: () => void) => void>(),
  fetch: vi.fn(),
}));

// In particular, the production lazy import must never load Expo's native code.
vi.mock('expo-notifications', () => ({
  setNotificationHandler: mocks.setNotificationHandler,
  addNotificationReceivedListener: mocks.addNotificationReceivedListener,
  addNotificationResponseReceivedListener: mocks.addNotificationResponseReceivedListener,
  getLastNotificationResponseAsync: mocks.getLastNotificationResponseAsync,
  clearLastNotificationResponseAsync: mocks.clearLastNotificationResponseAsync,
  getAllScheduledNotificationsAsync: mocks.getAllScheduledNotificationsAsync,
  cancelScheduledNotificationAsync: mocks.cancelScheduledNotificationAsync,
  cancelAllScheduledNotificationsAsync: mocks.cancelAllScheduledNotificationsAsync,
  scheduleNotificationAsync: mocks.scheduleNotificationAsync,
  getPermissionsAsync: mocks.getPermissionsAsync,
  requestPermissionsAsync: mocks.requestPermissionsAsync,
  getExpoPushTokenAsync: mocks.getExpoPushTokenAsync,
  setNotificationChannelAsync: mocks.setNotificationChannelAsync,
  AndroidImportance: { MAX: 5, HIGH: 4 },
}));
vi.mock('react-native', () => ({ Platform: mocks.platform }));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: mocks.getItem, setItem: mocks.setItem },
}));
vi.mock('../constants/oauth', () => ({ getApiBaseUrl: mocks.getApiBaseUrl }));
vi.mock('../lib/link-security', () => ({ findFirstOwnedSeelenplanerinUrl: mocks.findOwnedUrl }));
vi.mock('../lib/open-owned-url', () => ({ openSeelenplanerinUrl: mocks.openOwnedUrl }));
vi.mock('../app/nachrichten', () => ({ saveNachricht: mocks.saveNachricht }));
vi.mock('../lib/impulse-notification-navigation', () => ({
  isDailyImpulseNotification: mocks.isDailyImpulse,
  queueDailyImpulseNavigation: mocks.queueDailyImpulse,
}));
vi.mock('expo-router', () => ({ router: { push: mocks.routerPush } }));

// vi.mock intercepts ESM imports, not the legacy require('expo-router') path.
// Install a temporary cache entry rather than evaluate the real Expo router.
const localRequire = createRequire(import.meta.url);
const routerModulePath = localRequire.resolve('expo-router');
let originalRouterModule: NodeModule | undefined;
let receivedListener: ((notification: Notification) => void) | undefined;
let responseListener: ((response: NotificationResponse) => void) | undefined;
let cleanups: Array<() => void> = [];

function notification(type: string, options: { id?: string; title?: string | null; body?: string | null } = {}): Notification {
  return {
    date: 1,
    request: {
      identifier: options.id ?? 'notification-1',
      trigger: null,
      content: {
        title: options.title === undefined ? 'Ein neuer Impuls' : options.title,
        subtitle: null,
        body: options.body === undefined ? 'Text mit https://www.seelenplanerin.de/ritual' : options.body,
        data: { type, date: '2026-12-09' },
        categoryIdentifier: null,
        sound: null,
        badge: 0,
      },
    },
  } as Notification;
}

function response(type: string, options: Parameters<typeof notification>[1] = {}, actionIdentifier = 'default'): NotificationResponse {
  return { notification: notification(type, options), actionIdentifier };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

async function settleLazyImports() {
  await import('expo-notifications');
  await new Promise<void>((resolve) => setImmediate(resolve));
}

async function startHandler() {
  const { initNotificationHandler } = await import('../lib/notifications');
  const cleanup = initNotificationHandler();
  cleanups.push(cleanup);
  await vi.waitFor(() => {
    expect(mocks.addNotificationReceivedListener).toHaveBeenCalledOnce();
    expect(mocks.addNotificationResponseReceivedListener).toHaveBeenCalledOnce();
  });
  await settleLazyImports();
  return cleanup;
}

function expectNoLegacyNavigation() {
  expect(mocks.findOwnedUrl).not.toHaveBeenCalled();
  expect(mocks.openOwnedUrl).not.toHaveBeenCalled();
  expect(mocks.routerPush).not.toHaveBeenCalled();
  expect(mocks.saveNachricht).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  mocks.platform.OS = 'ios';
  receivedListener = undefined;
  responseListener = undefined;
  cleanups = [];
  mocks.addNotificationReceivedListener.mockImplementation((listener) => {
    receivedListener = listener;
    return { remove: mocks.removeReceived };
  });
  mocks.addNotificationResponseReceivedListener.mockImplementation((listener) => {
    responseListener = listener;
    return { remove: mocks.removeResponse };
  });
  mocks.getLastNotificationResponseAsync.mockResolvedValue(null);
  mocks.clearLastNotificationResponseAsync.mockResolvedValue(undefined);
  mocks.getAllScheduledNotificationsAsync.mockResolvedValue([]);
  mocks.cancelScheduledNotificationAsync.mockResolvedValue(undefined);
  mocks.cancelAllScheduledNotificationsAsync.mockResolvedValue(undefined);
  mocks.scheduleNotificationAsync.mockResolvedValue('scheduled-offline');
  mocks.getPermissionsAsync.mockResolvedValue({ status: 'granted' });
  mocks.requestPermissionsAsync.mockResolvedValue({ status: 'granted' });
  mocks.getItem.mockResolvedValue(null);
  mocks.setItem.mockResolvedValue(undefined);
  mocks.findOwnedUrl.mockReturnValue(null);
  mocks.openOwnedUrl.mockResolvedValue(undefined);
  mocks.saveNachricht.mockResolvedValue(undefined);
  mocks.isDailyImpulse.mockImplementation((data) => data?.type === 'tagesimpuls' || data?.type === 'morgenimpuls');
  mocks.getApiBaseUrl.mockImplementation(() => { throw new Error('No API access allowed in offline notification tests'); });
  mocks.fetch.mockImplementation(() => { throw new Error('No network allowed in offline notification tests'); });
  vi.stubGlobal('fetch', mocks.fetch);
  originalRouterModule = localRequire.cache[routerModulePath];
  localRequire.cache[routerModulePath] = {
    id: routerModulePath,
    filename: routerModulePath,
    loaded: true,
    exports: { router: { push: mocks.routerPush } },
  } as NodeModule;
});

afterEach(() => {
  for (const cleanup of cleanups) cleanup();
  if (originalRouterModule) localRequire.cache[routerModulePath] = originalRouterModule;
  else delete localRequire.cache[routerModulePath];
  vi.useRealTimers();
  vi.unstubAllGlobals();
  expect(mocks.fetch).not.toHaveBeenCalled();
  expect(mocks.getApiBaseUrl).not.toHaveBeenCalled();
  expect(mocks.getExpoPushTokenAsync).not.toHaveBeenCalled();
});

describe('initNotificationHandler: native Impulsantworten bleiben auf dem Home-Pfad', () => {
  it.each(['tagesimpuls', 'morgenimpuls'])('stellt einen %s-Kaltstart in die Queue und quittiert ihn erst nach Verbrauch', async (type) => {
    mocks.getLastNotificationResponseAsync.mockResolvedValue(response(type, { id: 'cold-start' }, 'tap'));
    await startHandler();
    expect(mocks.getLastNotificationResponseAsync).toHaveBeenCalledOnce();
    expect(mocks.isDailyImpulse).toHaveBeenCalledWith({ type, date: '2026-12-09' });
    expect(mocks.queueDailyImpulse.mock.calls).toEqual([['cold-start:tap', expect.any(Function)]]);
    expect(mocks.clearLastNotificationResponseAsync).not.toHaveBeenCalled();
    expectNoLegacyNavigation();
    mocks.queueDailyImpulse.mock.calls[0][1]();
    expect(mocks.clearLastNotificationResponseAsync).toHaveBeenCalledOnce();
  });

  it.each(['tagesimpuls', 'morgenimpuls'])('stellt einen live geklickten %s in die Queue, nicht in Nachrichten oder externe Navigation', async (type) => {
    await startHandler();
    responseListener!(response(type, { id: 'live-response' }, 'open'));
    expect(mocks.queueDailyImpulse.mock.calls).toEqual([['live-response:open', expect.any(Function)]]);
    expect(mocks.clearLastNotificationResponseAsync).not.toHaveBeenCalled();
    expectNoLegacyNavigation();
    mocks.queueDailyImpulse.mock.calls[0][1]();
    expect(mocks.clearLastNotificationResponseAsync).toHaveBeenCalledOnce();
  });

  it('behält den bisherigen Owned-URL- und Nachrichtenpfad für andere Live-Antworten', async () => {
    const ownedUrl = 'https://www.seelenplanerin.de/ritual';
    mocks.findOwnedUrl.mockReturnValue(ownedUrl);
    await startHandler();
    const body = `Dein Ritual: ${ownedUrl}`;
    responseListener!(response('vollmond', { title: 'Vollmond', body }));
    expect(mocks.findOwnedUrl.mock.calls).toEqual([[body]]);
    expect(mocks.openOwnedUrl.mock.calls).toEqual([[ownedUrl]]);
    expect(mocks.routerPush.mock.calls).toEqual([[{ pathname: '/nachrichten', params: { title: 'Vollmond', body } }]]);
    expect(mocks.queueDailyImpulse).not.toHaveBeenCalled();
    expect(mocks.clearLastNotificationResponseAsync).not.toHaveBeenCalled();
    expect(mocks.saveNachricht).not.toHaveBeenCalled();
  });

  it('öffnet bei einer anderen Antwort ohne Owned-URL nur Nachrichten mit bisherigen Fallbacks', async () => {
    await startHandler();
    responseListener!(response('jahreskreis', { title: null, body: null }));
    expect(mocks.findOwnedUrl.mock.calls).toEqual([['']]);
    expect(mocks.openOwnedUrl).not.toHaveBeenCalled();
    expect(mocks.routerPush.mock.calls).toEqual([[{ pathname: '/nachrichten', params: { title: 'Die Seelenplanerin', body: '' } }]]);
    expect(mocks.queueDailyImpulse).not.toHaveBeenCalled();
  });

  it('leitet eine nicht tägliche Kaltstartantwort nicht versehentlich über die Impulsqueue um', async () => {
    mocks.getLastNotificationResponseAsync.mockResolvedValue(response('neumond'));
    await startHandler();
    expect(mocks.queueDailyImpulse).not.toHaveBeenCalled();
    expect(mocks.clearLastNotificationResponseAsync).not.toHaveBeenCalled();
    expectNoLegacyNavigation();
  });

  it.each(['tagesimpuls', 'morgenimpuls'])('archiviert einen empfangenen %s nicht', async (type) => {
    await startHandler();
    receivedListener!(notification(type));
    await settleLazyImports();
    expect(mocks.isDailyImpulse).toHaveBeenCalledWith({ type, date: '2026-12-09' });
    expect(mocks.queueDailyImpulse).not.toHaveBeenCalled();
    expectNoLegacyNavigation();
  });

  it.each([
    ['Vollmond', 'Vollmond'],
    [null, 'Die Seelenplanerin'],
  ])('speichert andere empfangene Nachrichten mit Titel %s weiterhin im Archiv', async (title, expectedTitle) => {
    await startHandler();
    receivedListener!(notification('vollmond', { title, body: 'Heute ist dein Ritual.' }));
    await vi.waitFor(() => expect(mocks.saveNachricht.mock.calls).toEqual([[expectedTitle, 'Heute ist dein Ritual.']]));
    expect(mocks.queueDailyImpulse).not.toHaveBeenCalled();
    expect(mocks.routerPush).not.toHaveBeenCalled();
    expect(mocks.openOwnedUrl).not.toHaveBeenCalled();
  });

  it('legt für andere Receipts ohne Text keinen leeren Archiveintrag an', async () => {
    await startHandler();
    receivedListener!(notification('neumond', { body: null }));
    await settleLazyImports();
    expect(mocks.saveNachricht).not.toHaveBeenCalled();
  });

  it('entfernt beim Cleanup beide bereits registrierten Listener', async () => {
    const cleanup = await startHandler();
    expect(mocks.removeReceived).not.toHaveBeenCalled();
    expect(mocks.removeResponse).not.toHaveBeenCalled();
    cleanup();
    cleanups = [];
    expect(mocks.removeReceived).toHaveBeenCalledOnce();
    expect(mocks.removeResponse).toHaveBeenCalledOnce();
    await settleLazyImports();
    expect(mocks.addNotificationReceivedListener).toHaveBeenCalledOnce();
    expect(mocks.addNotificationResponseReceivedListener).toHaveBeenCalledOnce();
  });

  it('registriert nach sofortigem Cleanup keine verspäteten Listener oder Handler', async () => {
    const { initNotificationHandler } = await import('../lib/notifications');
    const cleanup = initNotificationHandler();
    cleanup();
    await settleLazyImports();
    expect(mocks.setNotificationHandler).not.toHaveBeenCalled();
    expect(mocks.addNotificationReceivedListener).not.toHaveBeenCalled();
    expect(mocks.addNotificationResponseReceivedListener).not.toHaveBeenCalled();
    expect(mocks.getLastNotificationResponseAsync).not.toHaveBeenCalled();
    expect(mocks.removeReceived).not.toHaveBeenCalled();
    expect(mocks.removeResponse).not.toHaveBeenCalled();
  });

  it('ignoriert eine erst nach Cleanup aufgelöste Kaltstartantwort', async () => {
    const lastResponse = deferred<NotificationResponse | null>();
    mocks.getLastNotificationResponseAsync.mockReturnValue(lastResponse.promise);
    const cleanup = await startHandler();
    cleanup();
    cleanups = [];
    lastResponse.resolve(response('tagesimpuls', { id: 'too-late' }));
    await settleLazyImports();
    expect(mocks.queueDailyImpulse).not.toHaveBeenCalled();
    expect(mocks.clearLastNotificationResponseAsync).not.toHaveBeenCalled();
    expect(mocks.removeReceived).toHaveBeenCalledOnce();
    expect(mocks.removeResponse).toHaveBeenCalledOnce();
    expectNoLegacyNavigation();
  });

  it('behandelt einen fehlgeschlagenen Kaltstartabruf ohne weitere Aktionen', async () => {
    mocks.getLastNotificationResponseAsync.mockRejectedValue(new Error('offline native response unavailable'));
    await startHandler();
    expect(mocks.queueDailyImpulse).not.toHaveBeenCalled();
    expectNoLegacyNavigation();
  });
});

describe('cancelLegacyMorningImpulseNotifications: selektive lokale Migration', () => {
  it('entfernt nur type=morgenimpuls und erhält Mond-, Jahreskreis- und aktuelle Impulsanfragen', async () => {
    mocks.getAllScheduledNotificationsAsync.mockResolvedValue([
      notification('morgenimpuls', { id: 'legacy-1' }).request,
      notification('vollmond', { id: 'full-moon' }).request,
      notification('neumond', { id: 'new-moon' }).request,
      notification('jahreskreis', { id: 'ritual' }).request,
      notification('tagesimpuls', { id: 'current-daily' }).request,
      notification('morgenimpuls', { id: 'legacy-2' }).request,
      { identifier: 'missing-data', content: {} },
      { identifier: 'title-only', content: { title: 'Morgenimpuls', data: {} } },
    ]);
    const { cancelLegacyMorningImpulseNotifications } = await import('../lib/notifications');
    await cancelLegacyMorningImpulseNotifications();
    expect(mocks.getAllScheduledNotificationsAsync).toHaveBeenCalledOnce();
    expect(mocks.cancelScheduledNotificationAsync.mock.calls).toEqual([['legacy-1'], ['legacy-2']]);
    expect(mocks.cancelAllScheduledNotificationsAsync).not.toHaveBeenCalled();
    expect(mocks.getPermissionsAsync).not.toHaveBeenCalled();
    expect(mocks.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(mocks.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  it('fordert auch ohne alte Morgenimpulse weder Permissions noch globale Löschung an', async () => {
    mocks.getAllScheduledNotificationsAsync.mockResolvedValue([notification('vollmond').request]);
    const { cancelLegacyMorningImpulseNotifications } = await import('../lib/notifications');
    await cancelLegacyMorningImpulseNotifications();
    expect(mocks.cancelScheduledNotificationAsync).not.toHaveBeenCalled();
    expect(mocks.cancelAllScheduledNotificationsAsync).not.toHaveBeenCalled();
    expect(mocks.getPermissionsAsync).not.toHaveBeenCalled();
    expect(mocks.requestPermissionsAsync).not.toHaveBeenCalled();
  });
});

describe('scheduleAllNotifications: kein zweiter lokaler Morgenimpuls', () => {
  beforeEach(() => {
    // Local calendar constructors match the production scheduling timezone.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 1, 12, 0, 0));
    mocks.getItem.mockResolvedValue(JSON.stringify({
      enabled: true,
      vollmondReminder: true,
      neumondReminder: true,
      jahreskreisReminder: true,
      morgenimpuls: true,
      morgenimpulsZeit: { hour: 7, minute: 15 },
    }));
  });

  it('plant trotz morgenimpuls=true ausschließlich die unveränderten sechs Ritual-Datumsreminder', async () => {
    const { scheduleAllNotifications } = await import('../lib/notifications');
    expect(await scheduleAllNotifications()).toBe(6);
    expect(mocks.getItem).toHaveBeenCalledWith('seelenplanerin_notification_settings');
    expect(mocks.cancelAllScheduledNotificationsAsync).toHaveBeenCalledOnce();
    expect(mocks.scheduleNotificationAsync).toHaveBeenCalledTimes(6);
    const requests = mocks.scheduleNotificationAsync.mock.calls.map(([request]) => request);
    expect(requests.map((request) => ({
      title: request.content.title,
      data: request.content.data,
      trigger: request.trigger,
    }))).toEqual([
      { title: 'Morgen: Langmond (Vollmond)', data: { type: 'vollmond', date: '2026-12-24' }, trigger: { type: 'date', date: new Date(2026, 11, 23, 19) } },
      { title: 'Langmond (Vollmond)', data: { type: 'vollmond', date: '2026-12-24' }, trigger: { type: 'date', date: new Date(2026, 11, 24, 8) } },
      { title: 'Morgen: Neumond', data: { type: 'neumond', date: '2026-12-09' }, trigger: { type: 'date', date: new Date(2026, 11, 8, 19) } },
      { title: 'Neumond', data: { type: 'neumond', date: '2026-12-09' }, trigger: { type: 'date', date: new Date(2026, 11, 9, 8) } },
      { title: 'Morgen: Yule – Wintersonnenwende', data: { type: 'jahreskreis', date: '2026-12-21' }, trigger: { type: 'date', date: new Date(2026, 11, 20, 19) } },
      { title: 'Yule – Wintersonnenwende', data: { type: 'jahreskreis', date: '2026-12-21' }, trigger: { type: 'date', date: new Date(2026, 11, 21, 8) } },
    ]);
    for (const request of requests) {
      expect(request.content.data.type).not.toBe('morgenimpuls');
      expect(request.content.data.type).not.toBe('tagesimpuls');
      expect(request.trigger).not.toHaveProperty('repeats');
      expect(request.trigger.type).toBe('date');
    }
    expect(mocks.getPermissionsAsync).not.toHaveBeenCalled();
    expect(mocks.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('bewahrt die vorhandenen Mondfilter und Vortags-/Tagestermine bei aktivierter Morgenimpuls-Einstellung', async () => {
    mocks.getItem.mockResolvedValue(JSON.stringify({
      enabled: true, vollmondReminder: true, neumondReminder: false, jahreskreisReminder: false,
      morgenimpuls: true, morgenimpulsZeit: { hour: 7, minute: 15 },
    }));
    const { scheduleAllNotifications } = await import('../lib/notifications');
    expect(await scheduleAllNotifications()).toBe(2);
    expect(mocks.scheduleNotificationAsync.mock.calls.map(([request]) => ({ data: request.content.data, trigger: request.trigger }))).toEqual([
      { data: { type: 'vollmond', date: '2026-12-24' }, trigger: { type: 'date', date: new Date(2026, 11, 23, 19) } },
      { data: { type: 'vollmond', date: '2026-12-24' }, trigger: { type: 'date', date: new Date(2026, 11, 24, 8) } },
    ]);
  });

  it('plant keinen Repeat, wenn allein die alte Morgenimpuls-Einstellung aktiviert ist', async () => {
    mocks.getItem.mockResolvedValue(JSON.stringify({
      enabled: true, vollmondReminder: false, neumondReminder: false, jahreskreisReminder: false,
      morgenimpuls: true, morgenimpulsZeit: { hour: 7, minute: 15 },
    }));
    const { scheduleAllNotifications } = await import('../lib/notifications');
    expect(await scheduleAllNotifications()).toBe(0);
    expect(mocks.scheduleNotificationAsync).not.toHaveBeenCalled();
  });
});
