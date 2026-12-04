import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Switch, View } from 'react-native';
import { Button, C, Copy, Heading, Label, Page, Section } from '@/components/seelen-design';
import { DEFAULT_SETTINGS, NotificationSettings, loadSettings, saveSettings, hasNotificationPermissions, requestNotificationPermissions, registerPushTokenWithServer, scheduleAllNotifications, cancelAllNotifications } from '@/lib/notifications';
import { getNextExaktePhasen } from '@/lib/moon-phase';
import { initWebPush, isPushEnabled, isWebPushSupported } from '@/lib/web-push-client';
import { getApiBaseUrl } from '@/constants/oauth';
const categories: { key: 'vollmondReminder' | 'neumondReminder' | 'jahreskreisReminder'; label: string }[] = [
  { key: 'vollmondReminder', label: 'Vollmond-Rituale' }, { key: 'neumondReminder', label: 'Neumond-Rituale' }, { key: 'jahreskreisReminder', label: 'Jahreskreisfeste' },
];
export default function RemindersScreen() {
  const [settings, setSettings] = useState<NotificationSettings>(DEFAULT_SETTINGS);
  const [permission, setPermission] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [supported, setSupported] = useState(false);
  const isWeb = Platform.OS === 'web';
  const preview = isWeb && typeof window !== 'undefined' && window.location.hostname.endsWith('manus.computer');
  useEffect(() => { void loadSettings().then(setSettings); if (isWeb) { setSupported(isWebPushSupported()); void isPushEnabled().then(setPermission).catch(() => {}); } else { void hasNotificationPermissions().then(setPermission); } }, [isWeb]);
  const update = async (key: keyof NotificationSettings, value: boolean) => {
    if (preview && key === 'enabled') { setMessage('In dieser unveröffentlichten Vorschau wird kein Gerät registriert und keine Nachricht versendet.'); return; }
    setBusy(true); setMessage('');
    try {
      let allowed = permission;
      if (key === 'enabled' && value && !allowed) {
        if (isWeb) { const result = await initWebPush(getApiBaseUrl()); allowed = result.success; if (!allowed) setMessage(result.error || 'Bitte erlaube Benachrichtigungen in den Geräte-Einstellungen.'); }
        else allowed = await requestNotificationPermissions();
        setPermission(allowed);
        if (!allowed) { if (!isWeb) setMessage('Bitte erlaube Benachrichtigungen in den Geräte-Einstellungen.'); return; }
      }
      const next = { ...settings, [key]: value }; await saveSettings(next); setSettings(next);
      if (!isWeb) { if (next.enabled) { await registerPushTokenWithServer(); await scheduleAllNotifications(); } else await cancelAllNotifications(); }
    } catch { setMessage('Die Einstellung konnte gerade nicht gespeichert werden. Bitte versuche es erneut.'); } finally { setBusy(false); }
  };
  return <Page back><Section><Label>Nur auf deinen Wunsch</Label><Heading>Erinnerungen</Heading><Copy>Lass dich an deine Rituale erinnern.</Copy><Copy>Dein Tagesimpuls kommt automatisch um 07:00 Uhr (Europe/Berlin), wenn Push-Nachrichten für dein Gerät aktiviert sind.</Copy></Section>
    <Section tone="rosa"><Heading style={{ fontSize: 27 }}>Benachrichtigungen</Heading><Copy>{permission ? 'Benachrichtigungen sind für dieses Gerät erlaubt.' : 'Du entscheidest, ob du Benachrichtigungen erhalten möchtest.'}</Copy>
      {isWeb ? <>{supported || preview ? <Button title={permission ? 'Benachrichtigungen sind aktiv' : 'Benachrichtigungen aktivieren'} disabled={busy || permission} onPress={() => { void update('enabled', true); }} /> : <Copy>Dieser Browser unterstützt Push-Nachrichten hier nicht. Auf dem iPhone öffnest du die installierte Web-App über den Home-Bildschirm.</Copy>}</> : <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><Copy>Ritual-Erinnerungen</Copy><Switch accessibilityLabel="Ritual-Erinnerungen" value={settings.enabled} onValueChange={value => { void update('enabled', value); }} trackColor={{ false: C.puder, true: C.bordeaux }} thumbColor={C.hell} disabled={busy} /></View>}
      {busy && <ActivityIndicator color={C.bordeaux} />}{!!message && <Copy>{message}</Copy>}
    </Section>
    {!isWeb && settings.enabled && <Section>{categories.map(category => <View key={category.key} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 11 }}><Copy style={{ flex: 1 }}>{category.label}</Copy><Switch accessibilityLabel={category.label} value={settings[category.key]} onValueChange={value => { void update(category.key, value); }} disabled={busy} trackColor={{ false: C.puder, true: C.bordeaux }} thumbColor={C.hell} /></View>)}</Section>}
    <Section><Label>Nächste Mondphasen</Label>{getNextExaktePhasen(new Date(), 4).map(event => <View key={event.datum.toISOString()} style={{ paddingVertical: 8 }}><Heading style={{ fontSize: 26, lineHeight: 31 }}>{event.name}</Heading><Copy>{event.datum.toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin', day: 'numeric', month: 'long', year: 'numeric' })}</Copy></View>)}</Section>
  </Page>;
}
