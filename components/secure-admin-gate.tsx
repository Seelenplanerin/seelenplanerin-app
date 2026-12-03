import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, AppState, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { ScreenContainer } from './screen-container';
import { getApiBaseUrl } from '@/constants/oauth';
import { loginRauhAdmin } from '@/lib/raunaechte-admin-api';
import { verifySecureAdminSession, logoutSecureAdminSession } from '@/lib/secure-admin-session';

/** Presentation guard only. Every API also verifies the administrator independently. */
export function SecureAdminGate({ children }: { children: ReactNode }) {
  const [allowed, setAllowed] = useState(false);
  const [checking, setChecking] = useState(true);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    const check = async () => {
      const verified = await verifySecureAdminSession();
      if (alive) { setAllowed(verified); setChecking(false); }
    };
    void check();
    const timer = setInterval(() => { void check(); }, 30_000);
    const listener = AppState.addEventListener('change', state => { if (state === 'active') void check(); });
    return () => { alive = false; clearInterval(timer); listener.remove(); void logoutSecureAdminSession(); };
  }, []);
  const login = async () => {
    if (busy || !password) return;
    setBusy(true); setError('');
    try {
      await loginRauhAdmin(getApiBaseUrl(), password);
      if (!await verifySecureAdminSession()) throw new Error();
      setPassword(''); setAllowed(true);
    } catch { setError('Admin-Anmeldung nicht möglich. Bitte prüfe dein serverseitiges Adminpasswort.'); }
    finally { setBusy(false); }
  };
  if (checking) return <ScreenContainer><View style={s.center}><ActivityIndicator color="#5B1626" /></View></ScreenContainer>;
  if (allowed) return <>{children}</>;
  return <ScreenContainer><View style={s.center}><View style={s.form}>
    <Text style={s.heading}>Verwaltung</Text>
    <Text style={s.label}>Serverseitiges Adminpasswort</Text>
    <TextInput accessibilityLabel="Serverseitiges Adminpasswort" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoCorrect={false} textContentType="password" autoComplete="current-password" maxLength={256} onSubmitEditing={() => void login()} style={s.input} />
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    <Pressable accessibilityRole="button" disabled={busy || !password} onPress={() => void login()} style={({ pressed }) => [s.button, (pressed || busy) && s.dim]}><Text style={s.buttonText}>{busy ? 'Anmelden …' : 'Anmelden'}</Text></Pressable>
  </View></View></ScreenContainer>;
}
const s = StyleSheet.create({ center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F4E6E2', padding: 24 }, form: { width: '100%', maxWidth: 400 }, heading: { fontFamily: 'CormorantGaramond', fontSize: 38, color: '#5B1626', textAlign: 'center', marginBottom: 24 }, label: { fontFamily: 'Jost', color: '#3E0E1A', marginBottom: 8 }, input: { backgroundColor: '#E6CFCA', borderColor: '#D9BDB6', borderWidth: 1, borderRadius: 12, padding: 14, fontFamily: 'Jost', color: '#3E0E1A' }, button: { marginTop: 20, borderRadius: 30, backgroundColor: '#5B1626', padding: 15 }, buttonText: { fontFamily: 'Jost', color: '#F4E6E2', textAlign: 'center' }, error: { marginTop: 12, fontFamily: 'Jost', color: '#5B1626' }, dim: { opacity: 0.6 } });
