import React, { useState, useEffect, useCallback } from "react";
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet, Linking,
  TextInput, KeyboardAvoidingView, Platform, Alert, FlatList,
  ActivityIndicator,
} from "react-native";
import { ScreenContainer } from "@/components/screen-container";
import { router } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect } from "@react-navigation/native";
import { getApiBaseUrl } from "@/constants/oauth";
import { OFFICIAL_OFFERS } from "@/data/angebote";
import { openSeelenplanerinUrl } from "@/lib/open-owned-url";
import { authenticatedFetch } from "@/lib/community-auth-fetch";
import { useCommunityAudio } from "@/lib/use-community-audio";
import { communityAudioReference } from "@/lib/community-audio";
import { visibleCommunityPosts } from "@/lib/community-sample-posts";
import { communityRequest, getCommunityMe, loginCommunity, logoutCommunity, setCommunityToken, subscribeCommunitySession, type CommunitySessionUser } from "@/lib/community-session";

// ── Song-Interface (gleich wie in musik.tsx) ──
interface Song {
  id: string;
  titel: string;
  beschreibung: string;
  spotifyUrl?: string;
  appleMusicUrl?: string;
  youtubeUrl?: string;
  mp3Url?: string;
  mp3FileName?: string;
  emoji: string;
  kategorie: "musik" | "meditation" | "ritual" | "mantra";
  verfuegbar: boolean;
}

const C = {
  bg: "#F4E6E2", card: "#E6CFCA", rose: "#5B1626", roseLight: "#E6CFCA",
  gold: "#5B1626", goldLight: "#D9BDB6", brown: "#5B1626", brownMid: "#3E0E1A",
  muted: "#3E0E1A", border: "#D9BDB6", surface: "#F4E6E2",
};

interface CommunityPost {
  id: string;
  emoji: string;
  titel: string;
  text: string;
  datum: string;
  von: string;
  istLara: boolean;
}

interface QAFrage {
  id: number | string;
  frage: string;
  von: string;
  vonEmail?: string;
  datum: string;
  antwort?: string | null;
  antwortDatum?: string | null;
}

const ANGEBOTE = [
  { emoji: "☕", titel: "Soul Talk", preis: "Kostenlos", beschreibung: "30 Min. kostenloses Kennenlerngespräch", url: "https://dieseelenplanerin.de/kontakt" },
  { emoji: "🔮", titel: OFFICIAL_OFFERS.auraReading.name, preis: OFFICIAL_OFFERS.auraReading.priceLabel, beschreibung: "Tiefes Aura-Reading mit persönlicher Botschaft", url: OFFICIAL_OFFERS.auraReading.url },
  { emoji: "✨", titel: OFFICIAL_OFFERS.thetaHealing.name, preis: OFFICIAL_OFFERS.thetaHealing.priceLabel, beschreibung: "Intensive 1:1-Begleitung für dein persönliches Thema", url: OFFICIAL_OFFERS.thetaHealing.url },
];

const POSTS_KEY = "community_posts";
const QA_KEY = "community_qa_fragen";

const POST_EMOJIS = ["🌸", "🌙", "✨", "💎", "🔮", "🌿", "🦋", "💫", "🕯️", "🌈"];

type CommunityUser = CommunitySessionUser;

async function getPosts(): Promise<CommunityPost[]> {
  const data = await AsyncStorage.getItem(POSTS_KEY);
  if (!data) return [];
  try {
    const parsed = JSON.parse(data);
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}

async function savePosts(posts: CommunityPost[]) {
  await AsyncStorage.setItem(POSTS_KEY, JSON.stringify(posts));
}

async function getQAFragen(): Promise<QAFrage[]> {
  try {
    const API_URL = getApiBaseUrl();
    const res = await authenticatedFetch(`${API_URL}/api/trpc/communityQA.list`);
    const json = await res.json();
    const questions = json?.result?.data?.json || json?.result?.data || [];
    return questions.map((q: any) => ({
      id: q.id,
      frage: q.frage,
      von: q.von,
      vonEmail: q.vonEmail,
      datum: q.datum,
      antwort: q.antwort || undefined,
      antwortDatum: q.antwortDatum || undefined,
    }));
  } catch (e) {
    console.warn("[QA] Fehler beim Laden der Fragen:", e);
    return [];
  }
}

async function saveQAAnswer(id: number, antwort: string): Promise<boolean> {
  try {
    const API_URL = getApiBaseUrl();
    const res = await authenticatedFetch(`${API_URL}/api/trpc/communityQA.answer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ json: { id, antwort } }),
    });
    return res.ok;
  } catch (e) {
    console.warn("[QA] Fehler beim Antworten:", e);
    return false;
  }
}

async function submitQuestion(frage: string, von: string, vonEmail?: string): Promise<boolean> {
  try {
    const API_URL = getApiBaseUrl();
    const res = await authenticatedFetch(`${API_URL}/api/trpc/communityQA.ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ json: { frage, von, vonEmail } }),
    });
    return res.ok;
  } catch (e) {
    console.warn("[QA] Fehler beim Senden der Frage:", e);
    return false;
  }
}

async function deleteQuestion(id: number): Promise<boolean> {
  try {
    const API_URL = getApiBaseUrl();
    const res = await authenticatedFetch(`${API_URL}/api/trpc/communityQA.delete`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ json: { id } }),
    });
    return res.ok;
  } catch (e) {
    console.warn("[QA] Fehler beim Löschen:", e);
    return false;
  }
}

function formatDatum(isoString: string): string {
  const d = new Date(isoString);
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffDays = Math.floor(diffMs / 86400000);
  if (diffDays === 0) return "Heute";
  if (diffDays === 1) return "Gestern";
  if (diffDays < 7) return `Vor ${diffDays} Tagen`;
  return d.toLocaleDateString("de-DE", { day: "numeric", month: "short" });
}

// Platzhalter-Meditationen entfernt – nur echte hochgeladene Meditationen werden angezeigt

interface ServerMeditation {
  id: number;
  title: string;
  description: string | null;
  emoji: string | null;
  audioUrl: string;
  isPremium: number;
  isActive: number;
  createdAt: string;
}

function MeditationenSektion({ audio }: { audio: ReturnType<typeof useCommunityAudio> }) {
  const [songs, setSongs] = useState<Song[]>([]);
  const [playingSongId, setPlayingSongId] = useState<string | null>(null);
  const [loadingMeditations, setLoadingMeditations] = useState(true);

  // Never read cached premium URLs or local grants after a failed request.
  useFocusEffect(useCallback(() => {
    let active = true;
    setLoadingMeditations(true);
    setSongs([]);
    communityRequest<ServerMeditation[]>("meditations.list").then(result => {
      if (active) setSongs(result.map(m => ({ id: String(m.id), titel: m.title, beschreibung: m.description || "", mp3Url: communityAudioReference(m), emoji: m.emoji || "", kategorie: "meditation", verfuegbar: true })));
    }).catch(() => { if (active) setSongs([]); }).finally(() => { if (active) setLoadingMeditations(false); });
    return () => { active = false; audio.stop(); };
  }, [audio.stop]));

  const handlePlay = (song: Song) => {
    if (song.mp3Url) {
      audio.play(song.mp3Url);
      setPlayingSongId(audio.currentUrl === song.mp3Url && audio.isPlaying ? null : song.id);
    } else if (song.spotifyUrl) {
      Linking.openURL(song.spotifyUrl);
    } else if (song.appleMusicUrl) {
      Linking.openURL(song.appleMusicUrl);
    } else if (song.youtubeUrl) {
      Linking.openURL(song.youtubeUrl);
    }
  };

  const formatTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s.toString().padStart(2, "0")}`;
  };

  if (!loadingMeditations && songs.length === 0) return null;

  return (
    <View>
      <Text style={ms.sec}>🧘‍♀️ Meditationen</Text>
      
      {/* Hochgeladene Meditationen mit Player */}
      {songs.length > 0 && (
        <View>
          {songs.map((song) => {
            const isActive = audio.currentUrl === song.mp3Url;
            return (
              <TouchableOpacity
                key={song.id}
                style={[ms.meditCard, isActive && ms.meditCardActive]}
                onPress={() => handlePlay(song)}
                activeOpacity={0.85}
              >
                <View style={ms.meditRow}>
                  <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 28 }}>{song.emoji}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={ms.meditTitel}>{song.titel}</Text>
                    <Text style={ms.meditBeschreibung}>{song.beschreibung}</Text>
                    {song.mp3Url && (
                      <View style={ms.meditBadgeRow}>
                        <View style={ms.mp3Badge}>
                          <Text style={ms.mp3BadgeText}>🎧 In-App</Text>
                        </View>
                      </View>
                    )}
                  </View>
                  <View style={[ms.playBtn, isActive && audio.isPlaying && ms.playBtnActive]}>
                    {audio.loading && isActive ? (
                      <ActivityIndicator size="small" color={C.bg} />
                    ) : (
                      <Text style={ms.playBtnText}>{isActive && audio.isPlaying ? "⏸" : "▶"}</Text>
                    )}
                  </View>
                </View>
                {isActive && (audio.isPlaying || audio.currentTime > 0) && (
                  <View style={ms.progressSection}>
                    <View style={ms.progressBar}>
                      <View style={[ms.progressFill, { width: `${audio.progress * 100}%` }]} />
                    </View>
                    <View style={ms.timeRow}>
                      <Text style={ms.timeText}>{formatTime(audio.currentTime)}</Text>
                      <Text style={ms.timeText}>{formatTime(audio.duration)}</Text>
                    </View>
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {/* Loading-Indicator */}
      {loadingMeditations && songs.length === 0 && (
        <View style={{ marginHorizontal: 16, marginBottom: 12, alignItems: "center", padding: 20 }}>
          <ActivityIndicator size="small" color={C.gold} />
          <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 13, color: C.muted, marginTop: 8 }}>Meditationen werden geladen...</Text>
        </View>
      )}

      {/* Now Playing Bar */}
      {audio.isPlaying && (
        <View style={ms.nowPlayingBar}>
          <Text style={ms.nowPlayingText}>🎧 Meditation läuft...</Text>
          <TouchableOpacity onPress={audio.stop} activeOpacity={0.7}>
            <Text style={ms.stopText}>■ Stop</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

const ms = StyleSheet.create({
  sec: { fontFamily: "CormorantGaramond", fontWeight: "400", fontSize: 24, color: C.brown, marginHorizontal: 16, marginTop: 20, marginBottom: 12 },
  meditCard: {
    marginHorizontal: 16, marginBottom: 10, backgroundColor: C.card,
    borderRadius: 16, padding: 16, borderWidth: 1, borderColor: C.border,
  },
  meditCardActive: { backgroundColor: C.roseLight, borderColor: C.rose },
  meditRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  meditTitel: { fontFamily: "CormorantGaramond", fontWeight: "400", fontSize: 22, color: C.brown },
  meditBeschreibung: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 12, color: C.muted, marginTop: 2, lineHeight: 17 },
  meditBadgeRow: { flexDirection: "row", gap: 6, marginTop: 4 },
  mp3Badge: { backgroundColor: C.roseLight, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 },
  mp3BadgeText: { fontFamily: "Jost", fontWeight: "400", fontSize: 10, color: C.rose, },
  playBtn: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: C.rose,
    alignItems: "center", justifyContent: "center",
  },
  playBtnActive: { backgroundColor: C.gold },
  playBtnText: { color: "#F4E6E2", fontFamily: "Jost-Light", fontWeight: "400", fontSize: 16 },
  progressSection: { marginTop: 10 },
  progressBar: { height: 3, backgroundColor: C.border, borderRadius: 2, overflow: "hidden" },
  progressFill: { height: "100%", backgroundColor: C.rose, borderRadius: 2 },
  timeRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 4 },
  timeText: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 10, color: C.muted },
  meditPreviewCard: {
    width: 160, backgroundColor: C.card, borderRadius: 16, padding: 14,
    borderWidth: 1, borderColor: C.border, alignItems: "center",
  },
  meditPreviewTitel: { fontFamily: "CormorantGaramond", fontWeight: "400", fontSize: 21, color: C.brown, textAlign: "center", marginBottom: 4 },
  meditPreviewDauer: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 11, color: C.gold, marginBottom: 4 },
  meditPreviewBeschreibung: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 10, color: C.muted, textAlign: "center", lineHeight: 14, marginBottom: 8 },
  comingSoonBadge: { backgroundColor: C.surface, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
  comingSoonText: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 10, color: C.muted, },
  nowPlayingBar: {
    marginHorizontal: 16, marginTop: 8, marginBottom: 4, backgroundColor: C.roseLight,
    borderRadius: 12, padding: 12, flexDirection: "row", justifyContent: "space-between", alignItems: "center",
    borderWidth: 1, borderColor: C.rose,
  },
  nowPlayingText: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 13, color: C.brown, },
  stopText: { fontFamily: "Jost", fontWeight: "400", fontSize: 13, color: C.rose, },
});

export default function CommunityScreen() {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fehler, setFehler] = useState("");
  const [checking, setChecking] = useState(true);
  const [userName, setUserName] = useState("");
  const [currentUser, setCurrentUser] = useState<CommunityUser | null>(null);

  // Post-Erstellung
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [showNewPost, setShowNewPost] = useState(false);
  const [newPostTitel, setNewPostTitel] = useState("");
  const [newPostText, setNewPostText] = useState("");
  const [selectedEmoji, setSelectedEmoji] = useState("🌸");

  // Q&A – Frage an die Seelenplanerin
  const [qaFragen, setQaFragen] = useState<QAFrage[]>([]);
  const [showNewFrage, setShowNewFrage] = useState(false);
  const [newFrage, setNewFrage] = useState("");
  const [frageGesendet, setFrageGesendet] = useState(false);
  const [replyingTo, setReplyingTo] = useState<number | string | null>(null);
  const [replyText, setReplyText] = useState("");

  // Passwort ändern
  const [resetSent, setResetSent] = useState(false);
  const [showChangePw, setShowChangePw] = useState(false);
  const [newPw, setNewPw] = useState("");
  const [newPwConfirm, setNewPwConfirm] = useState("");

  // E-Mail-Einwilligung
  const [emailConsent, setEmailConsent] = useState(false);
  const [consentLoading, setConsentLoading] = useState(false);

  // Audio für Meditationen
  const audio = useCommunityAudio();

  // Community identities never grant admin powers. Administration remains in the verified admin area.
  const isAdmin = false;

  const handleDeletePost = async (postId: string) => {
    Alert.alert(
      "Beitrag löschen",
      "Möchtest du diesen Beitrag wirklich löschen?",
      [
        { text: "Abbrechen", style: "cancel" },
        {
          text: "Löschen",
          style: "destructive",
          onPress: async () => {
            const updatedPosts = posts.filter(p => p.id !== postId);
            setPosts(updatedPosts);
            await savePosts(updatedPosts);
          },
        },
      ]
    );
  };

  const loadEmailConsent = async (userEmail: string) => {
    try {
      const result = await communityRequest<{ consent: boolean }>("communityUsers.getEmailConsent", { email: userEmail });
      setEmailConsent(result.consent === true);
    } catch { setEmailConsent(false); }
  };
  const handleToggleEmailConsent = async (newValue: boolean) => {
    if (!currentUser || consentLoading) return;
    setConsentLoading(true);
    try {
      await communityRequest("communityUsers.updateEmailConsent", { email: currentUser.email, consent: newValue }, true);
      setEmailConsent(newValue);
    } catch { Alert.alert("Nicht gespeichert", "Die Einwilligung konnte nicht auf dem Server bestätigt werden."); }
    finally { setConsentLoading(false); }
  };
  useEffect(() => subscribeCommunitySession(() => {
    setIsLoggedIn(false); setCurrentUser(null); setQaFragen([]); audio.stop();
  }), [audio.stop]);
  // Every focus requires a fresh server identity; cached profile/password data grants nothing.
  useFocusEffect(useCallback(() => {
    let active = true;
    setChecking(true);
    setIsLoggedIn(false);
    setQaFragen([]);
    getCommunityMe().then(async user => {
      if (!active) return;
      setCurrentUser(user); setUserName(user.name); setIsLoggedIn(true);
      setShowChangePw(user.mustChangePassword);
      void loadEmailConsent(user.email);
      getPosts().then(items => { if (active) setPosts(items); });
      getQAFragen().then(items => { if (active) setQaFragen(items); });
    }).catch(() => { if (active) { setCurrentUser(null); setIsLoggedIn(false); } })
      .finally(() => { if (active) setChecking(false); });
    return () => { active = false; setIsLoggedIn(false); audio.stop(); };
  }, [audio.stop]));

  const validateEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

  const handleLogin = async () => {
    if (!validateEmail(email.trim()) || !password) { setFehler("Bitte gib deine E-Mail-Adresse und dein Passwort ein."); return; }
    setChecking(true);
    try {
      const user = await loginCommunity(email, password);
      setCurrentUser(user); setUserName(user.name); setIsLoggedIn(true);
      setPassword(""); setFehler(""); setShowChangePw(user.mustChangePassword);
      void loadEmailConsent(user.email);
      setPosts(await getPosts()); setQaFragen(await getQAFragen());
    } catch { setFehler("Anmeldung nicht möglich. Bitte prüfe deine Zugangsdaten oder kontaktiere die Seelenplanerin."); }
    finally { setChecking(false); }
  };
  const handleLogout = async () => {
    audio.stop(); setIsLoggedIn(false); setCurrentUser(null); setQaFragen([]);
    setEmail(""); setPassword(""); setUserName(""); setShowNewPost(false); setShowChangePw(false);
    try { await logoutCommunity(); } catch { /* Local token is cleared even when the server is unavailable. */ }
  };
  const handleChangePassword = async () => {
    if (newPw.length < 4) { setFehler("Das Passwort muss mindestens 4 Zeichen haben."); return; }
    if (newPw !== newPwConfirm) { setFehler("Die Passwörter stimmen nicht überein."); return; }
    if (!currentUser) return;
    try {
      const result = await communityRequest<{ success: boolean; token?: string }>("communityUsers.update", { email: currentUser.email, password: newPw, mustChangePassword: 0 }, true);
      if (!result.success || !result.token) throw new Error("Keine Sitzungsbestätigung");
      await setCommunityToken(result.token);
      setCurrentUser(await getCommunityMe());
      setShowChangePw(false); setNewPw(""); setNewPwConfirm(""); setFehler("");
      Alert.alert("Passwort geändert", "Dein neues Passwort wurde auf dem Server gespeichert.");
    } catch { setFehler("Keine Serverbestätigung. Bitte erneut anmelden oder die Seelenplanerin kontaktieren."); }
  };

  const handleSendFrage = async () => {
    if (!newFrage.trim()) return;
    const success = await submitQuestion(newFrage.trim(), userName, currentUser?.email);
    if (success) {
      // Fragen neu laden vom Server
      const updated = await getQAFragen();
      setQaFragen(updated);
      setNewFrage("");
      setShowNewFrage(false);
      setFrageGesendet(true);
      setTimeout(() => setFrageGesendet(false), 4000);
    } else {
      Alert.alert("Fehler", "Deine Frage konnte nicht gesendet werden. Bitte versuche es erneut.");
    }
  };

  const handleCreatePost = async () => {
    if (!newPostTitel.trim()) {
      Alert.alert("Titel fehlt", "Bitte gib deinem Beitrag einen Titel.");
      return;
    }
    if (!newPostText.trim()) {
      Alert.alert("Text fehlt", "Bitte schreibe etwas für deinen Beitrag.");
      return;
    }

    const newPost: CommunityPost = {
      id: `user-${Date.now()}`,
      emoji: selectedEmoji,
      titel: newPostTitel.trim(),
      text: newPostText.trim(),
      datum: new Date().toISOString(),
      von: userName,
      istLara: false,
    };

    const updatedPosts = [newPost, ...posts];
    setPosts(updatedPosts);
    await savePosts(updatedPosts);
    setNewPostTitel("");
    setNewPostText("");
    setSelectedEmoji("🌸");
    setShowNewPost(false);
  };

  if (checking) {
    return <ScreenContainer containerClassName="bg-[#3E0E1A]" style={{ backgroundColor: C.bg }}><View style={{ flex: 1, backgroundColor: C.bg }} /></ScreenContainer>;
  }

  // ── Passwort ändern (nach erstem Login mit temporärem Passwort) ──
  if (isLoggedIn && showChangePw) {
    return (
      <ScreenContainer containerClassName="bg-[#3E0E1A]" style={{ backgroundColor: C.bg }}>
        <KeyboardAvoidingView
          style={{ flex: 1, backgroundColor: C.bg }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <ScrollView contentContainerStyle={s.loginContainer} keyboardShouldPersistTaps="handled">
            <Text style={s.loginEmoji}>🔑</Text>
            <Text style={s.loginTitel}>Passwort ändern</Text>
            <Text style={s.loginSub}>
              Bitte wähle ein neues, persönliches Passwort für deinen Community-Zugang.
            </Text>

            <View style={s.loginCard}>
              <Text style={s.loginLabel}>Neues Passwort</Text>
              <TextInput
                style={s.loginInput}
                placeholder="Dein neues Passwort"
                placeholderTextColor={C.muted}
                secureTextEntry
                value={newPw}
                onChangeText={(t) => { setNewPw(t); setFehler(""); }}
                returnKeyType="next"
                autoCapitalize="none"
              />

              <Text style={[s.loginLabel, { marginTop: 4 }]}>Passwort bestätigen</Text>
              <TextInput
                style={s.loginInput}
                placeholder="Passwort wiederholen"
                placeholderTextColor={C.muted}
                secureTextEntry
                value={newPwConfirm}
                onChangeText={(t) => { setNewPwConfirm(t); setFehler(""); }}
                returnKeyType="done"
                onSubmitEditing={handleChangePassword}
                autoCapitalize="none"
              />

              {fehler !== "" && <Text style={s.loginFehler}>{fehler}</Text>}

              <TouchableOpacity style={s.loginBtn} onPress={handleChangePassword} activeOpacity={0.85}>
                <Text style={s.loginBtnText}>Passwort speichern →</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </ScreenContainer>
    );
  }

  // ── Login / Registrierung ──
  if (!isLoggedIn) {
    return (
      <ScreenContainer containerClassName="bg-[#3E0E1A]" style={{ backgroundColor: C.bg }}>
        <KeyboardAvoidingView
          style={{ flex: 1, backgroundColor: C.bg }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <ScrollView contentContainerStyle={s.loginContainer} keyboardShouldPersistTaps="handled">
            <TouchableOpacity style={s.loginBack} onPress={() => router.replace("/(tabs)/ich" as any)} accessibilityRole="button" accessibilityLabel="Zurück zu Ich" activeOpacity={0.8}>
              <Text style={s.loginBackText}>← Zurück zu Ich</Text>
            </TouchableOpacity>
            <Text style={s.loginEmoji}>🌸</Text>
            <Text style={s.loginTitel}>Inner Circle</Text>
            <Text style={s.loginSub}>
              Melde dich an, um in deinen Seelenraum zu gelangen.
            </Text>

            {/* Nur Login - Registrierung nur über Admin */}

            <View style={s.loginCard}>

              <Text style={s.loginLabel}>E-Mail-Adresse</Text>
              <TextInput
                style={s.loginInput}
                placeholder="deine@email.de"
                placeholderTextColor={C.muted}
                value={email}
                onChangeText={(t) => { setEmail(t); setFehler(""); }}
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
                returnKeyType="next"
                textContentType="emailAddress"
              />

              <Text style={[s.loginLabel, { marginTop: 4 }]}>Passwort</Text>
              <TextInput
                style={s.loginInput}
                placeholder="Dein Passwort"
                placeholderTextColor={C.muted}
                secureTextEntry
                value={password}
                onChangeText={(t) => { setPassword(t); setFehler(""); }}
                returnKeyType="done"
                onSubmitEditing={handleLogin}
                autoCapitalize="none"
                textContentType="password"
              />



              {fehler !== "" && <Text style={s.loginFehler}>{fehler}</Text>}

              <TouchableOpacity
                style={s.loginBtn}
                onPress={handleLogin}
                activeOpacity={0.85}
              >
                <Text style={s.loginBtnText}>Anmelden →</Text>
              </TouchableOpacity>

              <TouchableOpacity
                  style={s.forgotBtn}
                  onPress={() => { setFehler(""); setResetSent(true); }}
                  activeOpacity={0.7}
                >
                  <Text style={s.forgotText}>Passwort vergessen?</Text>
                </TouchableOpacity>
                {resetSent && (
                  <View style={{ backgroundColor: C.goldLight, borderRadius: 12, padding: 14, marginTop: 12, borderWidth: 1, borderColor: C.border }}>
                    <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 14, color: C.brown, textAlign: "center", lineHeight: 20 }}>
                      Bitte kontaktiere hallo@seelenplanerin.de für Unterstützung mit deinem Zugang. Hier wird kein Passwort zurückgesetzt.
                    </Text>
                  </View>
                )}
            </View>

          </ScrollView>
        </KeyboardAvoidingView>
      </ScreenContainer>
    );
  }

  // ── Eingeloggt: Community-Feed ──
  return (
    <ScreenContainer containerClassName="bg-[#3E0E1A]" style={{ backgroundColor: C.bg }}>
      <KeyboardAvoidingView
        style={{ flex: 1, backgroundColor: C.bg }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView style={{ flex: 1 }} contentContainerStyle={s.frame} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <View style={s.header}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" }}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                <Text style={s.headerTitle}>Community 🌸</Text>
                <Text style={s.headerSub}>
                  Willkommen, {userName}! Schön, dass du da bist.
                </Text>
              </View>
              <TouchableOpacity onPress={handleLogout} style={s.logoutBtn} activeOpacity={0.8}>
                <Text style={s.logoutText}>Abmelden</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* ══════════════════════════════════════════════ */}
          {/* ── PREMIUM-BEREICH – GROSS & AUFFÄLLIG ── */}
          {/* ══════════════════════════════════════════════ */}
          <TouchableOpacity
            style={s.premiumHero}
            onPress={() => router.push("/community-premium" as any)}
            activeOpacity={0.85}
          >
            <View style={s.premiumHeroInner}>
              <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 40, marginBottom: 8 }}>👑</Text>
              <Text style={s.premiumHeroTitle}>Inner Circle</Text>
              <Text style={s.premiumHeroSub}>
                Dein exklusiver Zugang zu Zyklustracker, Mondkalender & geführten Meditationen
              </Text>
              <View style={s.premiumHeroFeatures}>
                <View style={s.premiumFeatureRow}>
                  <Text style={s.premiumFeatureIcon}>🌸</Text>
                  <Text style={s.premiumFeatureText}>Persönlicher Zyklustracker</Text>
                </View>
                <View style={s.premiumFeatureRow}>
                  <Text style={s.premiumFeatureIcon}>🌙</Text>
                  <Text style={s.premiumFeatureText}>Mondphasen-Kalender 2026</Text>
                </View>
                <View style={s.premiumFeatureRow}>
                  <Text style={s.premiumFeatureIcon}>🧘</Text>
                  <Text style={s.premiumFeatureText}>Exklusive Meditationen</Text>
                </View>
                <View style={s.premiumFeatureRow}>
                  <Text style={s.premiumFeatureIcon}>📝</Text>
                  <Text style={s.premiumFeatureText}>Symptom- & Stimmungstracking</Text>
                </View>
              </View>
              <View style={s.premiumHeroBtn}>
                <Text style={s.premiumHeroBtnText}>Jetzt entdecken →</Text>
              </View>
            </View>
          </TouchableOpacity>

          {/* ── Meditationen Sektion ── */}
          <MeditationenSektion audio={audio} />

          {/* ══════════════════════════════════════════════ */}
          {/* ── FRAGE AN DIE SEELENPLANERIN ── */}
          {/* ══════════════════════════════════════════════ */}
          <View style={s.qaSection}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <Text style={s.sec}>🌙 Frage an die Seelenplanerin</Text>
              <TouchableOpacity
                style={s.qaAskBtn}
                onPress={() => { setShowNewFrage(!showNewFrage); setFrageGesendet(false); }}
                activeOpacity={0.8}
              >
                <Text style={s.qaAskBtnText}>{showNewFrage ? "✕ Schließen" : "✨ Frage stellen"}</Text>
              </TouchableOpacity>
            </View>

            {frageGesendet && (
              <View style={s.qaSuccessBox}>
                <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 18, marginBottom: 4 }}>✅</Text>
                <Text style={s.qaSuccessText}>Deine Frage wurde gesendet! Die Seelenplanerin wird sie bald beantworten.</Text>
              </View>
            )}

            {showNewFrage && (
              <View style={s.qaInputCard}>
                <Text style={s.qaInputLabel}>Deine Frage an die Seelenplanerin</Text>
                <TextInput
                  style={[s.qaInput, { height: 80, textAlignVertical: "top" }]}
                  placeholder="Was möchtest du wissen? Stelle deine Frage..."
                  placeholderTextColor={C.muted}
                  value={newFrage}
                  onChangeText={setNewFrage}
                  multiline
                  maxLength={300}
                />
                <Text style={s.qaCharCount}>{newFrage.length}/300</Text>
                <TouchableOpacity
                  style={[s.qaSendBtn, !newFrage.trim() && { opacity: 0.5 }]}
                  onPress={handleSendFrage}
                  disabled={!newFrage.trim()}
                  activeOpacity={0.85}
                >
                  <Text style={s.qaSendBtnText}>Frage senden \u2192</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Beantwortete Fragen */}
            {qaFragen.filter(f => f.antwort).length > 0 && (
              <View style={{ marginBottom: 8 }}>
                {qaFragen.filter(f => f.antwort).map(f => (
                  <View key={f.id} style={s.qaCard}>
                    <View style={s.qaFrageRow}>
                      <View style={s.qaFrageAvatar}>
                        <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 14 }}>🙋</Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={s.qaFrageVon}>{f.von}</Text>
                        <Text style={s.qaFrageDatum}>{formatDatum(f.datum)}</Text>
                      </View>
                    </View>
                    <Text style={s.qaFrageText}>{f.frage}</Text>
                    {f.antwort && (
                      <View style={s.qaAntwortBox}>
                        <View style={s.qaAntwortHeader}>
                          <View style={s.qaAntwortAvatar}>
                            <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 12 }}>🌸</Text>
                          </View>
                          <Text style={s.qaAntwortVon}>Die Seelenplanerin</Text>
                          {f.antwortDatum && <Text style={s.qaAntwortDatum}>{formatDatum(f.antwortDatum)}</Text>}
                        </View>
                        <Text style={s.qaAntwortText}>{f.antwort}</Text>
                      </View>
                    )}
                  </View>
                ))}
              </View>
            )}

            {/* Unbeantwortete Fragen */}
            {qaFragen.filter(f => !f.antwort).length > 0 && (
              <View style={{ marginBottom: 8 }}>
                <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 13, color: C.muted, marginHorizontal: 16, marginBottom: 8, fontStyle: "italic" }}>Warten auf Antwort...</Text>
                {qaFragen.filter(f => !f.antwort).map(f => (
                  <View key={f.id} style={[s.qaCard, { borderStyle: "dashed" as any }]}>
                    <View style={s.qaFrageRow}>
                      <View style={s.qaFrageAvatar}>
                        <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 14 }}>🙋</Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={s.qaFrageVon}>{f.von}</Text>
                        <Text style={s.qaFrageDatum}>{formatDatum(f.datum)}</Text>
                      </View>
                    </View>
                    <Text style={s.qaFrageText}>{f.frage}</Text>
                    {isAdmin ? (
                      replyingTo === f.id ? (
                        <View style={{ marginTop: 10 }}>
                          <TextInput
                            style={[s.qaInput, { height: 80, textAlignVertical: "top" }]}
                            placeholder="Deine Antwort als Seelenplanerin..."
                            placeholderTextColor={C.muted}
                            value={replyText}
                            onChangeText={setReplyText}
                            multiline
                            maxLength={500}
                          />
                          <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
                            <TouchableOpacity
                              style={[s.qaSendBtn, { flex: 1 }]}
                              onPress={async () => {
                                if (!replyText.trim()) return;
                                const success = await saveQAAnswer(Number(f.id), replyText.trim());
                                if (success) {
                                  const updated = await getQAFragen();
                                  setQaFragen(updated);
                                  setReplyingTo(null);
                                  setReplyText("");
                                } else {
                                  Alert.alert("Fehler", "Antwort konnte nicht gespeichert werden.");
                                }
                              }}
                              activeOpacity={0.85}
                            >
                              <Text style={s.qaSendBtnText}>Antworten</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={[s.qaSendBtn, { flex: 0.5, backgroundColor: C.surface }]}
                              onPress={() => { setReplyingTo(null); setReplyText(""); }}
                              activeOpacity={0.85}
                            >
                              <Text style={[s.qaSendBtnText, { color: C.muted }]}>Abbrechen</Text>
                            </TouchableOpacity>
                          </View>
                        </View>
                      ) : (
                        <TouchableOpacity
                          style={{ marginTop: 10, backgroundColor: C.goldLight, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 14, alignItems: "center", borderWidth: 1, borderColor: C.gold + "40" }}
                          onPress={() => { setReplyingTo(f.id); setReplyText(""); }}
                          activeOpacity={0.85}
                        >
                          <Text style={{ color: C.brown, fontFamily: "Jost-Light", fontWeight: "400", fontSize: 13 }}>💌 Jetzt antworten</Text>
                        </TouchableOpacity>
                      )
                    ) : (
                      <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 12, color: C.muted, fontStyle: "italic", marginTop: 8 }}>🕒 Die Seelenplanerin wird bald antworten...</Text>
                    )}
                  </View>
                ))}
              </View>
            )}
          </View>

          <Text style={s.sec}>📅 Buche Zeit mit der Seelenplanerin</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 12, paddingBottom: 4 }}>
            {ANGEBOTE.map((a, i) => (
              <TouchableOpacity key={i} style={s.angebotCard} onPress={() => void openSeelenplanerinUrl(a.url)} activeOpacity={0.85}>
                <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 32, marginBottom: 8 }}>{a.emoji}</Text>
                <Text style={s.angebotTitel}>{a.titel}</Text>
                <Text style={s.angebotBeschreibung}>{a.beschreibung}</Text>
                <Text style={s.angebotPreis}>{a.preis}</Text>
                <View style={s.angebotBtn}><Text style={s.angebotBtnText}>Buchen →</Text></View>
              </TouchableOpacity>
            ))}
          </ScrollView>

          {/* ── Neuen Beitrag schreiben ── */}
          <View style={s.newPostSection}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={s.sec}>💬 Community-Beiträge</Text>
              <TouchableOpacity
                style={s.newPostToggle}
                onPress={() => setShowNewPost(!showNewPost)}
                activeOpacity={0.8}
              >
                <Text style={s.newPostToggleText}>{showNewPost ? "✕ Schließen" : "✏️ Schreiben"}</Text>
              </TouchableOpacity>
            </View>

            {showNewPost && (
              <View style={s.newPostCard}>
                <Text style={s.newPostLabel}>Wähle ein Emoji für deinen Beitrag</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 8 }}>
                  {POST_EMOJIS.map(e => (
                    <TouchableOpacity
                      key={e}
                      style={[s.emojiBtn, selectedEmoji === e && s.emojiBtnActive]}
                      onPress={() => setSelectedEmoji(e)}
                      activeOpacity={0.7}
                    >
                      <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 22 }}>{e}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>

                <Text style={s.newPostLabel}>Titel</Text>
                <TextInput
                  style={s.newPostInput}
                  placeholder="z.B. Meine Erfahrung mit dem Vollmond-Ritual"
                  placeholderTextColor={C.muted}
                  value={newPostTitel}
                  onChangeText={setNewPostTitel}
                  returnKeyType="next"
                  maxLength={100}
                />

                <Text style={s.newPostLabel}>Dein Beitrag</Text>
                <TextInput
                  style={[s.newPostInput, { height: 100, textAlignVertical: "top" }]}
                  placeholder="Teile deine Erfahrungen, stelle eine Frage oder inspiriere andere..."
                  placeholderTextColor={C.muted}
                  value={newPostText}
                  onChangeText={setNewPostText}
                  multiline
                  maxLength={500}
                />

                <TouchableOpacity style={s.newPostSubmit} onPress={handleCreatePost} activeOpacity={0.85}>
                  <Text style={s.newPostSubmitText}>Beitrag veröffentlichen →</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>

          {/* ── Posts ── */}
          {visibleCommunityPosts(posts).map(post => (
            <View key={post.id} style={[s.postCard, post.istLara && s.postCardLara]}>
              <View style={s.postHeader}>
                <View style={[s.postAvatar, post.istLara && s.postAvatarLara]}>
                  <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 18 }}>{post.emoji}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Text style={s.postVon}>{post.von}</Text>
                    {post.istLara && <View style={s.laraTag}><Text style={s.laraTagText}>Seelenplanerin</Text></View>}
                  </View>
                  <Text style={s.postDatum}>{formatDatum(post.datum)}</Text>
                </View>
                {isAdmin && (
                  <TouchableOpacity
                    onPress={() => handleDeletePost(post.id)}
                    style={s.deleteBtn}
                    activeOpacity={0.7}
                  >
                    <Text style={s.deleteBtnText}>✕</Text>
                  </TouchableOpacity>
                )}
              </View>
              <Text style={s.postTitel}>{post.titel}</Text>
              <Text style={s.postText}>{post.text}</Text>
            </View>
          ))}

          {/* ══════════════════════════════════════════════ */}
          {/* ── E-MAIL-EINWILLIGUNG (DSGVO) ── */}
          {/* ══════════════════════════════════════════════ */}
          <View style={s.consentSection}>
            <Text style={s.sec}>✉️ E-Mail-Benachrichtigungen</Text>
            <View style={s.consentCard}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                <Text style={s.consentTitle}>Ich möchte E-Mails von der Seelenplanerin erhalten</Text>
                <Text style={s.consentDesc}>
                  Neuigkeiten, Rituale, Mondphasen-Tipps und exklusive Inhalte direkt in dein Postfach.
                </Text>
              </View>
              <TouchableOpacity
                style={[s.toggleTrack, emailConsent && s.toggleTrackActive]}
                onPress={() => handleToggleEmailConsent(!emailConsent)}
                activeOpacity={0.8}
                disabled={consentLoading}
              >
                <View style={[s.toggleThumb, emailConsent && s.toggleThumbActive]} />
              </TouchableOpacity>
            </View>
            <Text style={s.consentHint}>
              {emailConsent
                ? "✅ Du erhältst E-Mails von der Seelenplanerin. Du kannst dies jederzeit hier deaktivieren."
                : "Du erhältst aktuell keine E-Mails. Aktiviere den Toggle, um dabei zu sein."}
            </Text>
          </View>

          <TouchableOpacity
            style={s.instagramCard}
            onPress={() => Linking.openURL("https://www.instagram.com/die.seelenplanerin")}
            activeOpacity={0.85}
          >
            <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 28 }}>📸</Text>
            <View style={{ flex: 1 }}>
              <Text style={s.instagramTitel}>Folge mir auf Instagram</Text>
              <Text style={s.instagramHandle}>@die.seelenplanerin</Text>
            </View>
            <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 20, color: C.muted }}>›</Text>
          </TouchableOpacity>

          <View style={{ height: 40 }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenContainer>
  );
}

const s = StyleSheet.create({
  frame: { width: "100%", maxWidth: 860, alignSelf: "center" },
  loginContainer: { flexGrow: 1, width: "100%", maxWidth: 860, alignSelf: "center", backgroundColor: C.bg, padding: 24, justifyContent: "center", alignItems: "center", minHeight: 600 },
  loginBack: { alignSelf: "flex-start", borderRadius: 99, paddingVertical: 12, paddingHorizontal: 16, borderWidth: 1, borderColor: C.border, marginBottom: 24 },
  loginBackText: { fontFamily: "Jost", fontWeight: "400", fontSize: 14, color: C.brownMid },
  loginEmoji: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 60, marginBottom: 16 },
  loginTitel: { fontFamily: "CormorantGaramond", fontWeight: "400", fontSize: 40, color: C.brown, marginBottom: 8 },
  loginSub: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 14, color: C.muted, textAlign: "center", lineHeight: 21, marginBottom: 20, maxWidth: 300 },
  tabRow: { flexDirection: "row", marginBottom: 16, backgroundColor: C.surface, borderRadius: 12, padding: 3, width: "100%" },
  tab: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: "center" },
  tabActive: { backgroundColor: C.card, shadowColor: C.bg, shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  tabText: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 14, color: C.muted, },
  tabTextActive: { color: C.brown },
  loginCard: { width: "100%", maxWidth: 480, backgroundColor: C.card, borderRadius: 20, padding: 20, borderWidth: 1, borderColor: C.border, marginBottom: 16 },
  loginLabel: { fontFamily: "Jost", fontWeight: "400", fontSize: 13, color: C.brownMid, marginBottom: 6, },
  loginInput: { backgroundColor: C.surface, borderRadius: 12, padding: 14, fontFamily: "Jost-Light", fontWeight: "400", fontSize: 15, color: C.brown, borderWidth: 1, borderColor: C.border, marginBottom: 8 },
  loginFehler: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 13, color: C.muted, marginBottom: 10, textAlign: "center" },
  loginBtn: { backgroundColor: C.rose, borderRadius: 99, paddingVertical: 14, alignItems: "center", marginTop: 4 },
  forgotBtn: { alignItems: "center", marginTop: 12 },
  forgotText: { fontFamily: "Jost", fontWeight: "400", fontSize: 13, color: C.rose, },
  loginBtnText: { color: "#F4E6E2", fontFamily: "Jost", fontWeight: "400", fontSize: 15 },
  header: { backgroundColor: C.roseLight, padding: 20, paddingTop: 24 },
  headerTitle: { fontFamily: "CormorantGaramond", fontWeight: "400", fontSize: 36, color: C.brown },
  headerSub: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 14, color: C.muted, marginTop: 4 },
  logoutBtn: { paddingHorizontal: 12, paddingVertical: 6, backgroundColor: C.card, borderRadius: 99, borderWidth: 1, borderColor: C.border },
  logoutText: { fontFamily: "Jost", fontWeight: "400", fontSize: 12, color: C.muted },
  sec: { fontFamily: "CormorantGaramond", fontWeight: "400", fontSize: 24, color: C.brown, marginHorizontal: 16, marginTop: 20, marginBottom: 12 },
  angebotCard: { width: 180, backgroundColor: C.card, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: C.border, alignItems: "center" },
  angebotTitel: { fontFamily: "CormorantGaramond", fontWeight: "400", fontSize: 24, color: C.brown, marginBottom: 4, textAlign: "center" },
  angebotBeschreibung: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 11, color: C.muted, textAlign: "center", lineHeight: 16, marginBottom: 8 },
  angebotPreis: { fontFamily: "Jost", fontWeight: "400", fontSize: 16, color: C.rose, marginBottom: 10 },
  angebotBtn: { backgroundColor: C.rose, borderRadius: 99, paddingVertical: 8, paddingHorizontal: 16 },
  angebotBtnText: { color: "#F4E6E2", fontFamily: "Jost", fontWeight: "400", fontSize: 13 },
  postCard: { marginHorizontal: 16, marginBottom: 12, backgroundColor: C.card, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: C.border },
  postCardLara: { backgroundColor: C.roseLight, borderColor: C.rose },
  postHeader: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 10 },
  postAvatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.goldLight, alignItems: "center", justifyContent: "center" },
  postAvatarLara: { backgroundColor: C.rose },
  postVon: { fontFamily: "Jost", fontWeight: "400", fontSize: 14, color: C.brown },
  laraTag: { backgroundColor: C.gold, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 2 },
  laraTagText: { fontFamily: "Jost", fontWeight: "400", fontSize: 10, color: C.bg, },
  postDatum: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 11, color: C.muted },
  postTitel: { fontFamily: "CormorantGaramond", fontWeight: "400", fontSize: 24, color: C.brown, marginBottom: 6 },
  postText: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 13, color: C.brownMid, lineHeight: 20 },
  instagramCard: { marginHorizontal: 16, marginTop: 8, backgroundColor: C.card, borderRadius: 16, padding: 16, flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderColor: C.border },
  instagramTitel: { fontFamily: "CormorantGaramond", fontWeight: "400", fontSize: 23, color: C.brown },
  instagramHandle: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 13, color: C.rose },
  premiumHero: {
    marginHorizontal: 16, marginTop: 16, marginBottom: 4,
    borderRadius: 24, overflow: "hidden",
    shadowColor: C.gold, shadowOpacity: 0.25, shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 }, elevation: 8,
  },
  premiumHeroInner: {
    backgroundColor: C.roseLight, borderRadius: 24, padding: 24,
    alignItems: "center", borderWidth: 1, borderColor: C.border,
  },
  premiumHeroTitle: {
    fontFamily: "CormorantGaramond", fontWeight: "400", fontSize: 34, color: C.brown, marginBottom: 8,
    letterSpacing: 1,
  },
  premiumHeroSub: {
    fontFamily: "Jost-Light", fontWeight: "400", fontSize: 14, color: C.brownMid, textAlign: "center",
    lineHeight: 21, marginBottom: 16, maxWidth: 280,
  },
  premiumHeroFeatures: {
    width: "100%", marginBottom: 16,
  },
  premiumFeatureRow: {
    flexDirection: "row", alignItems: "center", gap: 10,
    paddingVertical: 6, paddingHorizontal: 12,
  },
  premiumFeatureIcon: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 18 },
  premiumFeatureText: {
    fontFamily: "Jost-Light", fontWeight: "400", fontSize: 14, color: C.brownMid, },
  premiumHeroBtn: {
    backgroundColor: C.gold, borderRadius: 99, paddingVertical: 14,
    paddingHorizontal: 32, alignItems: "center", width: "100%",
  },
  premiumHeroBtnText: {
    color: "#F4E6E2", fontFamily: "Jost", fontWeight: "400", fontSize: 16, },

  // Q&A – Frage an die Seelenplanerin
  qaSection: { marginTop: 8 },
  qaAskBtn: {
    backgroundColor: C.goldLight, borderRadius: 99, paddingHorizontal: 14, paddingVertical: 8,
    marginRight: 16, borderWidth: 1, borderColor: C.gold + "40",
  },
  qaAskBtnText: { color: "#F4E6E2", fontFamily: "Jost", fontWeight: "400", fontSize: 13, },
  qaSuccessBox: {
    marginHorizontal: 16, marginBottom: 12, backgroundColor: C.goldLight,
    borderRadius: 16, padding: 16, alignItems: "center",
    borderWidth: 1, borderColor: C.border,
  },
  qaSuccessText: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 13, color: C.brown, textAlign: "center", lineHeight: 20 },
  qaInputCard: {
    marginHorizontal: 16, marginBottom: 16, backgroundColor: C.card,
    borderRadius: 20, padding: 20, borderWidth: 1, borderColor: C.gold,
  },
  qaInputLabel: { fontFamily: "Jost", fontWeight: "400", fontSize: 13, color: C.brownMid, marginBottom: 8 },
  qaInput: {
    backgroundColor: C.surface, borderRadius: 12, padding: 14, fontFamily: "Jost-Light", fontWeight: "400", fontSize: 14,
    color: C.brown, borderWidth: 1, borderColor: C.border, marginBottom: 4,
  },
  qaCharCount: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 11, color: C.muted, textAlign: "right", marginBottom: 8 },
  qaSendBtn: {
    backgroundColor: C.gold, borderRadius: 99, paddingVertical: 14,
    alignItems: "center", marginTop: 4,
  },
  qaSendBtnText: { color: "#F4E6E2", fontFamily: "Jost", fontWeight: "400", fontSize: 15 },
  qaCard: {
    marginHorizontal: 16, marginBottom: 12, backgroundColor: C.card,
    borderRadius: 16, padding: 16, borderWidth: 1, borderColor: C.border,
  },
  qaFrageRow: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 8 },
  qaFrageAvatar: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: C.goldLight,
    alignItems: "center", justifyContent: "center",
  },
  qaFrageVon: { fontFamily: "Jost", fontWeight: "400", fontSize: 14, color: C.brown },
  qaFrageDatum: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 11, color: C.muted },
  qaFrageText: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 14, color: C.brownMid, lineHeight: 21 },
  qaAntwortBox: {
    marginTop: 12, backgroundColor: C.roseLight, borderRadius: 14,
    padding: 14, borderLeftWidth: 3, borderLeftColor: C.rose,
  },
  qaAntwortHeader: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 },
  qaAntwortAvatar: {
    width: 28, height: 28, borderRadius: 14, backgroundColor: C.rose,
    alignItems: "center", justifyContent: "center",
  },
  qaAntwortVon: { fontFamily: "Jost", fontWeight: "400", fontSize: 13, color: C.brown },
  qaAntwortDatum: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 11, color: C.muted, marginLeft: "auto" },
  qaAntwortText: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 13, color: C.brownMid, lineHeight: 20 },

  // Neuer Beitrag
  newPostSection: { marginTop: 4 },
  newPostToggle: {
    backgroundColor: C.rose, borderRadius: 99, paddingHorizontal: 14, paddingVertical: 8,
    marginRight: 16,
  },
  newPostToggleText: { color: C.bg, fontFamily: "Jost", fontWeight: "400", fontSize: 13, },
  newPostCard: {
    marginHorizontal: 16, marginBottom: 16, backgroundColor: C.card,
    borderRadius: 20, padding: 20, borderWidth: 1, borderColor: C.rose,
  },
  newPostLabel: { fontFamily: "Jost", fontWeight: "400", fontSize: 13, color: C.brownMid, marginBottom: 6, marginTop: 4 },
  newPostInput: {
    backgroundColor: C.surface, borderRadius: 12, padding: 14, fontFamily: "Jost-Light", fontWeight: "400", fontSize: 14,
    color: C.brown, borderWidth: 1, borderColor: C.border, marginBottom: 8,
  },
  emojiBtn: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: C.surface,
    alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: C.border,
  },
  emojiBtnActive: { borderColor: C.rose, backgroundColor: C.roseLight },
  newPostSubmit: {
    backgroundColor: C.rose, borderRadius: 99, paddingVertical: 14,
    alignItems: "center", marginTop: 8,
  },
  newPostSubmitText: { color: C.bg, fontFamily: "Jost", fontWeight: "400", fontSize: 15 },
  deleteBtn: {
    width: 32, height: 32, borderRadius: 16, backgroundColor: C.surface,
    alignItems: "center", justifyContent: "center", marginLeft: 8,
  },
  deleteBtnText: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 14, color: "#F4E6E2", },

  // E-Mail-Einwilligung
  consentSection: { marginTop: 8 },
  consentCard: {
    marginHorizontal: 16, backgroundColor: C.card, borderRadius: 16,
    padding: 16, borderWidth: 1, borderColor: C.border,
    flexDirection: "row", alignItems: "center",
  },
  consentTitle: { fontFamily: "CormorantGaramond", fontWeight: "400", fontSize: 23, color: C.brown, marginBottom: 4 },
  consentDesc: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 12, color: C.muted, lineHeight: 18 },
  consentHint: {
    fontFamily: "Jost-Light", fontWeight: "400", fontSize: 12, color: C.muted, fontStyle: "italic",
    marginHorizontal: 16, marginTop: 8, lineHeight: 18,
  },
  toggleTrack: {
    width: 52, height: 30, borderRadius: 15,
    backgroundColor: C.border, justifyContent: "center",
    paddingHorizontal: 3,
  },
  toggleTrackActive: { backgroundColor: C.rose },
  toggleThumb: {
    width: 24, height: 24, borderRadius: 12,
    backgroundColor: C.brown,
    shadowColor: C.bg, shadowOpacity: 0.15, shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 }, elevation: 3,
  },
  toggleThumbActive: { alignSelf: "flex-end" as const },
});
