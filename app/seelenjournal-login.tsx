import { useState } from "react";
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet, Alert,
  KeyboardAvoidingView, Platform, ScrollView, ActivityIndicator,
} from "react-native";
import { router } from "expo-router";
import { ScreenContainer } from "@/components/screen-container";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getApiBaseUrl } from "@/constants/oauth";
import { C } from "@/components/seelen-design";

function showAlert(title: string, msg: string) {
  if (Platform.OS === "web") { window.alert(`${title}\n${msg}`); }
  else { Alert.alert(title, msg); }
}

export default function SeelenjournalLoginScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleLogin() {
    if (!email.trim() || !password.trim()) {
      showAlert("Bitte ausfüllen", "E-Mail und Passwort sind erforderlich.");
      return;
    }
    setLoading(true);
    try {
      const API_BASE = getApiBaseUrl();
      const res = await fetch(`${API_BASE}/api/seelenjournal/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim().toLowerCase(), password: password.trim() }),
      });
      const data = await res.json();
      if (data.success) {
        await AsyncStorage.setItem("sj_token", data.token);
        await AsyncStorage.setItem("sj_client", JSON.stringify(data.client));
        router.replace("/seelenjournal" as any);
      } else {
        showAlert("Login fehlgeschlagen", data.error || "Bitte überprüfe deine Zugangsdaten.");
      }
    } catch (err) {
      showAlert("Fehler", "Verbindung zum Server fehlgeschlagen. Bitte versuche es später erneut.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <ScreenContainer edges={["top", "bottom", "left", "right"]} containerClassName="bg-[#F4E6E2]" style={s.page}>
      <KeyboardAvoidingView
        style={s.page}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          contentContainerStyle={s.scrollContent}
          style={s.scroll}
          keyboardShouldPersistTaps="handled"
        >
          {/* Zurück-Button */}
          <TouchableOpacity style={s.backBtn} onPress={() => router.back()} activeOpacity={0.7}>
            <Text style={s.backBtnText}>← Zurück</Text>
          </TouchableOpacity>

          <View style={s.container}>
            {/* Header */}
            <View style={s.headerSection}>
              <Text style={s.headerTitle}>Dein Seelenjournal</Text>
              <Text style={s.headerSub}>
                Dein persönlicher, geschützter Seelenraum.{"\n"}
                Melde dich mit deinen Zugangsdaten an.
              </Text>
            </View>

            {/* Login-Formular */}
            <View style={s.formCard}>
              <Text style={s.label}>E-Mail-Adresse</Text>
              <TextInput
                style={s.input}
                placeholder="deine@email.de"
                placeholderTextColor={C.bordeaux}
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="next"
              />

              <Text style={s.label}>Passwort</Text>
              <TextInput
                style={s.input}
                placeholder="Dein Passwort"
                placeholderTextColor={C.bordeaux}
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                returnKeyType="done"
                onSubmitEditing={handleLogin}
              />

              <TouchableOpacity
                style={[s.loginBtn, loading && { opacity: 0.6 }]}
                onPress={handleLogin}
                disabled={loading}
                activeOpacity={0.85}
              >
                {loading ? (
                  <ActivityIndicator color={C.hell} />
                ) : (
                  <Text style={s.loginBtnText}>Anmelden</Text>
                )}
              </TouchableOpacity>
            </View>

            {/* Hinweis */}
            <View style={s.hintCard}>
              <Text style={s.hintText}>
                Du hast deine Zugangsdaten von der Seelenplanerin erhalten.{"\n"}
                Bei Fragen wende dich direkt an Lara.
              </Text>
            </View>

            {/* Admin-Zugang */}
            <TouchableOpacity
              style={s.adminLink}
              onPress={() => router.push("/seelenjournal-admin" as any)}
              activeOpacity={0.7}
            >
              <Text style={s.adminLinkText}>Admin-Zugang</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenContainer>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.hell },
  scroll: { flex: 1, backgroundColor: C.hell },
  scrollContent: { flexGrow: 1, width: "100%", maxWidth: 860, alignSelf: "center", paddingTop: 20, paddingBottom: 40 },
  backBtn: { alignSelf: "flex-start", marginHorizontal: 22, paddingHorizontal: 15, paddingVertical: 9, minHeight: 40, borderRadius: 99, backgroundColor: C.rosa, justifyContent: "center" },
  backBtnText: { fontFamily: "Jost", fontSize: 14, lineHeight: 21, color: C.bordeaux },
  container: { width: "100%", maxWidth: 600, alignSelf: "center", paddingHorizontal: 22, paddingTop: 32, paddingBottom: 12, flexGrow: 1, justifyContent: "center" },
  headerSection: { alignItems: "center", marginBottom: 28 },
  headerTitle: { fontFamily: "CormorantGaramond", fontSize: 39, lineHeight: 44, color: C.bordeaux, textAlign: "center", marginBottom: 12 },
  headerSub: { fontFamily: "Jost-Light", fontSize: 16, color: C.wein, textAlign: "center", lineHeight: 25 },
  formCard: { backgroundColor: C.rosa, borderRadius: 22, padding: 20, borderWidth: 1, borderColor: C.puder, marginBottom: 18 },
  label: { fontFamily: "Jost", fontSize: 15, lineHeight: 22, color: C.wein, marginBottom: 8 },
  input: { fontFamily: "Jost-Light", backgroundColor: C.hell, borderRadius: 14, padding: 15, fontSize: 16, lineHeight: 24, minHeight: 54, color: C.wein, borderWidth: 1, borderColor: C.puder, marginBottom: 20 },
  loginBtn: { backgroundColor: C.bordeaux, borderRadius: 99, paddingVertical: 16, paddingHorizontal: 20, minHeight: 54, alignItems: "center", justifyContent: "center", marginTop: 4 },
  loginBtnText: { fontFamily: "Jost", color: C.hell, fontSize: 16, lineHeight: 23, textAlign: "center" },
  hintCard: { backgroundColor: C.rosa, borderRadius: 18, padding: 18, borderWidth: 1, borderColor: C.puder },
  hintText: { fontFamily: "Jost-Light", fontSize: 14, color: C.wein, textAlign: "center", lineHeight: 23 },
  adminLink: { marginTop: 22, alignSelf: "center", alignItems: "center", paddingVertical: 12, paddingHorizontal: 24, minHeight: 48, borderRadius: 99, borderWidth: 1, borderColor: C.gold, backgroundColor: C.bordeaux, maxWidth: "100%", justifyContent: "center" },
  adminLinkText: { fontFamily: "Jost", fontSize: 14, lineHeight: 22, color: C.gold, textAlign: "center" },
});
