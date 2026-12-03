import React, { useState, useEffect, useCallback } from "react";
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet,
  TextInput, FlatList, Alert, KeyboardAvoidingView, Platform,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import { ScreenContainer } from "@/components/screen-container";
import { C } from "@/components/seelen-design";

const STIMMUNGEN = [
  { emoji: "🌸", label: "Dankbar", farbe: C.rosa },
  { emoji: "✨", label: "Inspiriert", farbe: C.rosa },
  { emoji: "🌙", label: "Nachdenklich", farbe: C.rosa },
  { emoji: "💪", label: "Stark", farbe: C.rosa },
  { emoji: "😌", label: "Ruhig", farbe: C.rosa },
  { emoji: "🌊", label: "Bewegt", farbe: C.rosa },
  { emoji: "🔥", label: "Leidenschaftlich", farbe: C.rosa },
  { emoji: "🌿", label: "Geerdet", farbe: C.rosa },
];

const PROMPTS = [
  "Was hat mich heute bewegt?",
  "Wofür bin ich heute dankbar?",
  "Was möchte ich loslassen?",
  "Was wünsche ich mir für morgen?",
  "Welche Energie begleitet mich gerade?",
  "Was hat meine Seele heute geflüstert?",
  "Welche Erkenntnisse durfte ich heute sammeln?",
  "Was macht mich gerade glücklich?",
  "Welche Grenzen möchte ich setzen?",
  "Was brauche ich gerade am meisten?",
];

interface JournalEintrag {
  id: string;
  datum: string;
  stimmung: string;
  stimmungEmoji: string;
  text: string;
  prompt: string;
}

const STORAGE_KEY = "seelenplanerin_journal";

export default function JournalScreen() {
  const [eintraege, setEintraege] = useState<JournalEintrag[]>([]);
  const [ansicht, setAnsicht] = useState<"liste" | "neu">("liste");
  const [stimmung, setStimmung] = useState<typeof STIMMUNGEN[0] | null>(null);
  const [text, setText] = useState("");
  const [prompt, setPrompt] = useState(PROMPTS[0]);

  useEffect(() => {
    ladeEintraege();
    setPrompt(PROMPTS[Math.floor(Math.random() * PROMPTS.length)]);
  }, []);

  async function ladeEintraege() {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) setEintraege(JSON.parse(raw));
    } catch {}
  }

  async function speichereEintrag() {
    if (!text.trim() || !stimmung) {
      Alert.alert("Bitte ausfüllen", "Wähle eine Stimmung und schreibe etwas.");
      return;
    }
    const neuer: JournalEintrag = {
      id: Date.now().toString(),
      datum: new Date().toLocaleDateString("de-DE", { day: "2-digit", month: "long", year: "numeric" }),
      stimmung: stimmung.label,
      stimmungEmoji: stimmung.emoji,
      text: text.trim(),
      prompt,
    };
    const aktualisiert = [neuer, ...eintraege];
    setEintraege(aktualisiert);
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(aktualisiert));
    setText("");
    setStimmung(null);
    setAnsicht("liste");
    setPrompt(PROMPTS[Math.floor(Math.random() * PROMPTS.length)]);
  }

  async function loescheEintrag(id: string) {
    Alert.alert("Eintrag löschen?", "Dieser Eintrag wird unwiderruflich gelöscht.", [
      { text: "Abbrechen", style: "cancel" },
      {
        text: "Löschen", style: "destructive",
        onPress: async () => {
          const aktualisiert = eintraege.filter(e => e.id !== id);
          setEintraege(aktualisiert);
          await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(aktualisiert));
        },
      },
    ]);
  }

  const renderEintrag = useCallback(({ item }: { item: JournalEintrag }) => (
    <View style={s.eintragCard}>
      <View style={s.eintragHeader}>
        <Text style={s.eintragEmoji}>{item.stimmungEmoji}</Text>
        <View style={s.eintragMeta}>
          <Text style={s.eintragDatum}>{item.datum}</Text>
          <Text style={s.eintragStimmung}>{item.stimmung}</Text>
        </View>
        <TouchableOpacity onPress={() => loescheEintrag(item.id)} style={s.deleteBtn} activeOpacity={0.7}>
          <Text style={s.deleteBtnText}>✕</Text>
        </TouchableOpacity>
      </View>
      {item.prompt && <Text style={s.eintragPrompt}>{item.prompt}</Text>}
      <Text style={s.eintragText}>{item.text}</Text>
    </View>
  ), [eintraege]);

  if (ansicht === "neu") {
    return (
      <ScreenContainer containerClassName="bg-[#F4E6E2]" style={s.page}>
        <KeyboardAvoidingView style={s.page} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <ScrollView style={s.scroll} contentContainerStyle={s.frameContent} showsVerticalScrollIndicator={false}>
            <View style={s.neuHeader}>
              <View style={s.backRow}>
                <TouchableOpacity onPress={() => setAnsicht("liste")} style={s.backBtn} activeOpacity={0.8}>
                  <Text style={s.backBtnText}>← Zurück</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => router.push('/(tabs)/ich')} style={s.backBtn} activeOpacity={0.8}>
                  <Text style={s.backBtnText}>← Ich</Text>
                </TouchableOpacity>
              </View>
              <Text style={s.neuTitle}>Neuer Eintrag</Text>
            </View>

            {/* Prompt */}
            <View style={s.promptCard}>
              <Text style={s.promptLabel}>Schreibimpuls</Text>
              <Text style={s.promptText}>{prompt}</Text>
              <TouchableOpacity onPress={() => setPrompt(PROMPTS[Math.floor(Math.random() * PROMPTS.length)])} activeOpacity={0.8}>
                <Text style={s.promptRefresh}>Anderen Impuls →</Text>
              </TouchableOpacity>
            </View>

            {/* Stimmung */}
            <Text style={s.sectionLabel}>Wie fühlst du dich gerade?</Text>
            <View style={s.stimmungGrid}>
              {STIMMUNGEN.map(s2 => (
                <TouchableOpacity
                  key={s2.label}
                  style={[s.stimmungBtn, stimmung?.label === s2.label && s.stimmungSelected]}
                  onPress={() => setStimmung(s2)}
                  activeOpacity={0.8}
                >
                  <Text style={s.stimmungEmoji}>{s2.emoji}</Text>
                  <Text style={[s.stimmungLabel, stimmung?.label === s2.label && s.stimmungLabelSelected]}>{s2.label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Text */}
            <Text style={s.sectionLabel}>Deine Gedanken...</Text>
            <TextInput
              style={s.textArea}
              placeholder="Schreibe was deine Seele bewegt..."
              placeholderTextColor={C.bordeaux}
              value={text}
              onChangeText={setText}
              multiline
              numberOfLines={8}
              textAlignVertical="top"
            />

            <TouchableOpacity style={s.saveBtn} onPress={speichereEintrag} activeOpacity={0.85}>
              <Text style={s.saveBtnText}>Eintrag speichern</Text>
            </TouchableOpacity>
            <View style={{ height: 40 }} />
          </ScrollView>
        </KeyboardAvoidingView>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer containerClassName="bg-[#F4E6E2]" style={s.page}>
      <View style={s.frame}>
        <View style={s.neuHeader}>
          <TouchableOpacity onPress={() => router.push('/(tabs)/ich')} style={s.backBtn} activeOpacity={0.8}>
            <Text style={s.backBtnText}>← Ich</Text>
          </TouchableOpacity>
          <View style={s.header}>
            <View style={s.headerCopy}>
              <Text style={s.headerTitle}>Mein Seelenjournal</Text>
              <Text style={s.headerSub}>Dein persönlicher Raum für Gedanken</Text>
            </View>
            <TouchableOpacity style={s.neuBtn} onPress={() => setAnsicht("neu")} activeOpacity={0.85}>
              <Text style={s.neuBtnText}>+ Neu</Text>
            </TouchableOpacity>
          </View>
        </View>

        {eintraege.length === 0 ? (
          <ScrollView contentContainerStyle={s.leer} showsVerticalScrollIndicator={false}>
            <Text style={s.leerTitle}>Dein Journal wartet auf dich</Text>
            <Text style={s.leerDesc}>Schreibe deinen ersten Eintrag und beginne deine Seelenreise.</Text>
            <TouchableOpacity style={s.leerBtn} onPress={() => setAnsicht("neu")} activeOpacity={0.85}>
              <Text style={s.leerBtnText}>Ersten Eintrag schreiben</Text>
            </TouchableOpacity>
          </ScrollView>
        ) : (
          <FlatList
            data={eintraege}
            keyExtractor={item => item.id}
            renderItem={renderEintrag}
            contentContainerStyle={s.liste}
            showsVerticalScrollIndicator={false}
          />
        )}
      </View>
    </ScreenContainer>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.hell },
  scroll: { flex: 1, backgroundColor: C.hell },
  frame: { flex: 1, width: "100%", maxWidth: 860, alignSelf: "center" },
  frameContent: { flexGrow: 1, width: "100%", maxWidth: 860, alignSelf: "center" },
  header: { flexDirection: "row", flexWrap: "wrap", gap: 16, justifyContent: "space-between", alignItems: "center", marginTop: 18 },
  headerCopy: { flexGrow: 1, flexShrink: 1, flexBasis: 230, minWidth: 0 },
  headerTitle: { fontFamily: "CormorantGaramond", fontSize: 36, lineHeight: 40, color: C.bordeaux },
  headerSub: { fontFamily: "Jost-Light", fontSize: 15, lineHeight: 23, color: C.wein, marginTop: 6 },
  neuBtn: { backgroundColor: C.bordeaux, borderRadius: 99, minHeight: 46, paddingHorizontal: 22, paddingVertical: 11, justifyContent: "center" },
  neuBtnText: { fontFamily: "Jost", color: C.hell, fontSize: 15, lineHeight: 22, textAlign: "center" },
  liste: { padding: 20, gap: 14, paddingBottom: 40 },
  eintragCard: { backgroundColor: C.rosa, borderRadius: 20, padding: 20, borderWidth: 1, borderColor: C.puder },
  eintragHeader: { flexDirection: "row", alignItems: "center", marginBottom: 12 },
  eintragEmoji: { fontSize: 26, marginRight: 12 },
  eintragMeta: { flex: 1, minWidth: 0 },
  eintragDatum: { fontFamily: "Jost-Light", fontSize: 13, lineHeight: 20, color: C.wein, marginBottom: 2 },
  eintragStimmung: { fontFamily: "Jost", fontSize: 15, lineHeight: 22, color: C.bordeaux },
  deleteBtn: { padding: 12, minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 99 },
  deleteBtnText: { fontFamily: "Jost", fontSize: 15, color: C.bordeaux },
  eintragPrompt: { fontFamily: "Jost", fontSize: 14, lineHeight: 21, color: C.bordeaux, marginBottom: 10 },
  eintragText: { fontFamily: "Jost-Light", fontSize: 16, color: C.wein, lineHeight: 25 },
  leer: { flexGrow: 1, alignItems: "center", justifyContent: "center", padding: 24, paddingVertical: 48 },
  leerTitle: { fontFamily: "CormorantGaramond", fontSize: 32, lineHeight: 37, color: C.bordeaux, marginBottom: 12, textAlign: "center" },
  leerDesc: { fontFamily: "Jost-Light", fontSize: 16, color: C.wein, textAlign: "center", lineHeight: 24, marginBottom: 26, maxWidth: 400 },
  leerBtn: { backgroundColor: C.bordeaux, borderRadius: 99, paddingHorizontal: 24, paddingVertical: 15, minHeight: 52, maxWidth: "100%", justifyContent: "center" },
  leerBtnText: { fontFamily: "Jost", color: C.hell, fontSize: 16, lineHeight: 23, textAlign: "center" },
  neuHeader: { backgroundColor: C.hell, padding: 22, paddingTop: 20, borderBottomWidth: 1, borderBottomColor: C.puder },
  backRow: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  backBtn: { alignSelf: "flex-start", minHeight: 40, borderRadius: 99, paddingHorizontal: 15, paddingVertical: 9, backgroundColor: C.rosa, justifyContent: "center" },
  backBtnText: { fontFamily: "Jost", fontSize: 14, lineHeight: 21, color: C.bordeaux },
  neuTitle: { fontFamily: "CormorantGaramond", fontSize: 36, lineHeight: 41, color: C.bordeaux, marginTop: 18 },
  promptCard: { margin: 20, backgroundColor: C.bordeaux, borderRadius: 20, padding: 22, borderWidth: 1, borderColor: C.gold },
  promptLabel: { fontFamily: "Jost", fontSize: 12, lineHeight: 19, letterSpacing: 1.3, color: C.gold, marginBottom: 8 },
  promptText: { fontFamily: "CormorantGaramond", fontSize: 28, color: C.hell, lineHeight: 34, marginBottom: 12 },
  promptRefresh: { fontFamily: "Jost", fontSize: 14, lineHeight: 22, color: C.hell, paddingVertical: 7 },
  sectionLabel: { fontFamily: "Jost", fontSize: 16, lineHeight: 24, color: C.wein, marginHorizontal: 20, marginBottom: 12, marginTop: 4 },
  stimmungGrid: { flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 20, gap: 8, marginBottom: 20 },
  stimmungBtn: { flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 14, paddingVertical: 10, minHeight: 44, borderRadius: 99, backgroundColor: C.rosa, borderWidth: 1, borderColor: C.puder },
  stimmungSelected: { borderColor: C.bordeaux, backgroundColor: C.bordeaux },
  stimmungEmoji: { fontSize: 18 },
  stimmungLabel: { fontFamily: "Jost", fontSize: 14, lineHeight: 21, color: C.wein, flexShrink: 1 },
  stimmungLabelSelected: { color: C.hell },
  textArea: { fontFamily: "Jost-Light", marginHorizontal: 20, backgroundColor: C.rosa, borderRadius: 18, padding: 18, fontSize: 16, color: C.wein, lineHeight: 25, minHeight: 190, borderWidth: 1, borderColor: C.puder, marginBottom: 20 },
  saveBtn: { marginHorizontal: 20, backgroundColor: C.bordeaux, borderRadius: 99, paddingVertical: 16, paddingHorizontal: 20, minHeight: 54, alignItems: "center", justifyContent: "center" },
  saveBtnText: { fontFamily: "Jost", color: C.hell, fontSize: 16, lineHeight: 23, textAlign: "center" },
});
