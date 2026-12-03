import { Linking, Platform, Alert } from 'react-native';
import { planTexts, OfferId } from '@/lib/seelenplan';

export const APPOINTMENT = 'https://calendly.com/hallo-seelenplanerin/30min';
export const SHOP = 'https://dieseelenplanerin.de/shop';
export const WEBINAR = 'https://www.seelenplanerin.de/inbound-termine';
export const RAUHNAECHTE = 'https://www.seelenplanerin.de/';
export const SESSIONS = [
  { title: 'Aura Reading', url: 'https://dieseelenplanerin.de/aura-analyse' },
  { title: 'ThetaHealing', url: 'https://dieseelenplanerin.de/thetahealing' },
  { title: 'Seelenlegung', url: 'https://dieseelenplanerin.de/seelenlegung' },
];
export function whatsappFor(id: OfferId) { return 'https://wa.me/491707818703?text=' + encodeURIComponent(`Hallo Lara, ich komme aus deiner App und hätte gern mehr Infos: ${planTexts.T[id][1]}.`); }
export function isApprovedExternalUrl(value: string): boolean {
  try {
    const u = new URL(value);
    if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) return false;
    if (u.hostname === 'dieseelenplanerin.de' || u.hostname.endsWith('.dieseelenplanerin.de')) return true;
    if (u.hostname === 'www.dieseelenplanerin.store') return u.pathname === '/' && !u.search && !u.hash;
    if (u.hostname === 'www.seelenplanerin.de') return ['/', '/inbound-termine'].includes(u.pathname) && !u.search && !u.hash;
    if (u.hostname === 'calendly.com') return u.pathname === '/hallo-seelenplanerin/30min' && !u.search && !u.hash;
    if (u.hostname === 'wa.me') return u.pathname === '/491707818703' && Object.keys(Object.fromEntries(u.searchParams)).every(key => key === 'text') && Object.keys(planTexts.T).some(id => value === whatsappFor(id as OfferId));
    return false;
  } catch { return false; }
}
export async function openExternal(value: string): Promise<void> {
  if (!isApprovedExternalUrl(value)) { Alert.alert('Link nicht freigegeben', 'Dieses Ziel gehört nicht zu den freigegebenen Links.'); return; }
  try {
    if (Platform.OS === 'web' && typeof window !== 'undefined') { window.open(value, '_blank', 'noopener,noreferrer'); return; }
    await Linking.openURL(value);
  } catch { Alert.alert('Link konnte nicht geöffnet werden', 'Bitte versuche es erneut.'); }
}
