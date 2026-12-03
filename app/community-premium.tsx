import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet, TextInput,
  Alert, Platform, ActivityIndicator, Linking, Dimensions, AppState,
} from "react-native";
import { ScreenContainer } from "@/components/screen-container";
import { Button, Copy, Page, Section } from "@/components/seelen-design";
import { router } from "expo-router";
import { communityRequest, getCommunityMe, subscribeCommunitySession } from "@/lib/community-session";
import { useFocusEffect, useIsFocused } from "@react-navigation/native";
import { useCommunityAudio as usePremiumAudio } from "@/lib/use-community-audio";
import { communityAudioReference, privateAudioReference } from "@/lib/community-audio";
import Svg, { Circle, G, Text as SvgText } from "react-native-svg";
import {
  getMoonPhaseForDate,
  getMoonZodiac,
  getMoonIllumination,
  isMoonWaxing,
  getNextVollmond,
  getNextNeumond,
  getExakteHauptphasen,
} from "@/lib/moon-phase";
import {
  ZyklusEinstellungen,
  ZyklusTag,
  ZyklusUebersicht,
  SymptomEintrag,
  StimmungTyp,
  EnergieLevel,
  BlutungsStaerke,
  STIMMUNGEN,
  KOERPER_SYMPTOME,
  BLUTUNGS_OPTIONEN,
  berechneZyklusTag,
  berechneZyklusUebersicht,
  berechneZyklusKalender,
  speichereZyklusEinstellungen,
  ladeZyklusEinstellungen,
  speichereSymptomEintrag,
  ladeAlleSymptome,
  ladeSymptomFuerDatum,
  datumZuString,
} from "@/lib/zyklus-tracker";

const C = {
  bg: "#F4E6E2", card: "#E6CFCA", rose: "#5B1626", roseLight: "#E6CFCA",
  gold: "#5B1626", goldLight: "#D9BDB6", brown: "#5B1626", brownMid: "#3E0E1A",
  muted: "#3E0E1A", border: "#D9BDB6", surface: "#F4E6E2",
  purple: "#5B1626", purpleLight: "#E6CFCA", red: "#5B1626", green: "#3E0E1A", orange: "#D9BDB6", violet: "#3E0E1A", pink: "#5B1626", pinkLight: "#E6CFCA",
};

// Presentation only: tracker calculations and persisted values retain their original phase data.
function phaseColor(phase: { name?: string }): string {
  if (phase.name === "menstruation") return C.red;
  if (phase.name === "follikel") return C.green;
  if (phase.name === "eisprung") return C.orange;
  return C.violet;
}

const WOCHENTAGE_KURZ = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
const MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

// ── Song-Interface ──
interface Song {
  id: string;
  titel: string;
  beschreibung: string;
  mp3Url?: string;
  mp3FileName?: string;
  spotifyUrl?: string;
  appleMusicUrl?: string;
  youtubeUrl?: string;
  emoji: string;
  kategorie: string;
  verfuegbar: boolean;
}

// ── Premium Mondkalender ──
function getPremiumMondkalender() {
  const alleExakt = getExakteHauptphasen();
  const now = new Date();
  return alleExakt.map((phase) => {
    const zodiac = getMoonZodiac(phase.datum);
    let besonderheit = "";
    if (phase.name === "Vollmond") besonderheit = "Manifestation & Loslassen";
    else if (phase.name === "Neumond") besonderheit = "Intentionen setzen";
    else if (phase.name === "Erstes Viertel") besonderheit = "Entscheidungen treffen";
    else if (phase.name === "Letztes Viertel") besonderheit = "Reinigung & Aufräumen";
    const zeitStr = phase.datum.toLocaleTimeString("de-DE", {
      hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin",
    });
    return {
      datum: phase.datum.toLocaleDateString("de-DE", {
        weekday: "short", day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Berlin",
      }),
      phase: phase.name,
      emoji: phase.emoji,
      tierkreis: `${zodiac.symbol} ${zodiac.name}`,
      besonderheit,
      zeit: `${zeitStr} Uhr`,
      istVergangen: phase.datum.getTime() < now.getTime(),
    };
  });
}

// ── Synchronisations-Farbe ──
function getSyncFarbe(typ: string): string {
  if (typ === "harmonisch") return C.green;
  if (typ === "gegenläufig") return C.orange;
  return C.muted;
}

function getSyncLabel(typ: string): string {
  if (typ === "harmonisch") return "Im Einklang";
  if (typ === "gegenläufig") return "Gegenläufig";
  return "Neutral";
}

// ── Tageskreis-Komponente ──
function ZyklusKreis({
  zyklusTag,
  zyklusLaenge,
  phase,
  mondEmoji,
}: {
  zyklusTag: number;
  zyklusLaenge: number;
  phase: { name?: string; farbe: string; emoji: string; label: string };
  mondEmoji: string;
}) {
  const size = 220;
  const strokeWidth = 12;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = zyklusTag / zyklusLaenge;
  const strokeDashoffset = circumference * (1 - progress);
  const center = size / 2;

  return (
    <View style={{ alignItems: "center", marginVertical: 16 }}>
      <Svg width={size} height={size}>
        {/* Hintergrund-Kreis */}
        <Circle
          cx={center}
          cy={center}
          r={radius}
          stroke={C.surface}
          strokeWidth={strokeWidth}
          fill="none"
        />
        {/* Fortschritts-Kreis */}
        <Circle
          cx={center}
          cy={center}
          r={radius}
          stroke={phaseColor(phase)}
          strokeWidth={strokeWidth}
          fill="none"
          strokeDasharray={`${circumference}`}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          transform={`rotate(-90 ${center} ${center})`}
        />
      </Svg>
      {/* Innerer Text */}
      <View style={{
        position: "absolute", top: 0, left: 0, right: 0, bottom: 0,
        alignItems: "center", justifyContent: "center",
      }}>
        <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 38, marginBottom: 2 }}>{phase.emoji}</Text>
        <Text style={{ fontFamily: "CormorantGaramond", fontWeight: "400", fontSize: 36, color: C.brown }}>
          Tag {zyklusTag}
        </Text>
        <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 14, color: phaseColor(phase), marginTop: 2 }}>
          {phase.label}
        </Text>
        <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 18, marginTop: 4 }}>{mondEmoji}</Text>
      </View>
    </View>
  );
}

// ── Symptom-Logging Komponente ──
function SymptomLogger({
  datum,
  onSave,
}: {
  datum: string;
  onSave: () => void;
}) {
  const [stimmungen, setStimmungen] = useState<StimmungTyp[]>([]);
  const [energie, setEnergie] = useState<EnergieLevel>("mittel");
  const [koerperlich, setKoerperlich] = useState<string[]>([]);
  const [blutung, setBlutung] = useState<BlutungsStaerke | undefined>(undefined);
  const [notiz, setNotiz] = useState("");
  const [loading, setLoading] = useState(true);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setLoading(true);
    setSaved(false);
    ladeSymptomFuerDatum(datum).then((eintrag) => {
      if (eintrag) {
        setStimmungen(eintrag.stimmung ? [eintrag.stimmung] : []);
        setEnergie(eintrag.energie || "mittel");
        setKoerperlich(eintrag.symptome || []);
        setBlutung(eintrag.blutung);
        setNotiz(eintrag.notiz || "");
      } else {
        setStimmungen([]);
        setEnergie("mittel");
        setKoerperlich([]);
        setBlutung(undefined);
        setNotiz("");
      }
      setLoading(false);
    });
  }, [datum]);

  const toggleStimmung = (typ: StimmungTyp) => {
    setStimmungen(prev =>
      prev.includes(typ) ? prev.filter(s => s !== typ) : [...prev, typ]
    );
    setSaved(false);
  };

  const toggleSymptom = (symptom: string) => {
    setKoerperlich(prev =>
      prev.includes(symptom) ? prev.filter(s => s !== symptom) : [...prev, symptom]
    );
    setSaved(false);
  };

  const handleSave = async () => {
    const eintrag: SymptomEintrag = {
      datum,
      stimmung: stimmungen[0],
      energie,
      symptome: koerperlich,
      blutung,
      notiz: notiz.trim() || undefined,
    };
    await speichereSymptomEintrag(eintrag);
    setSaved(true);
    onSave();
  };

  if (loading) {
    return (
      <View style={{ padding: 20, alignItems: "center" }}>
        <ActivityIndicator color={C.rose} />
      </View>
    );
  }

  return (
    <View style={s.symptomContainer}>
      {/* Stimmung */}
      <Text style={s.symptomSectionTitle}>Wie fühlst du dich heute?</Text>
      <View style={s.symptomGrid}>
        {STIMMUNGEN.map((st) => {
          const isActive = stimmungen.includes(st.typ);
          return (
            <TouchableOpacity
              key={st.typ}
              style={[s.symptomChip, isActive && { backgroundColor: C.roseLight, borderColor: C.rose }]}
              onPress={() => toggleStimmung(st.typ)}
              activeOpacity={0.7}
            >
              <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 20 }}>{st.emoji}</Text>
              <Text style={[s.symptomChipText, isActive && { color: C.rose }]}>{st.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Energie */}
      <Text style={s.symptomSectionTitle}>Dein Energielevel</Text>
      <View style={s.energieRow}>
        {(["niedrig", "mittel", "hoch"] as EnergieLevel[]).map((level) => (
          <TouchableOpacity
            key={level}
            style={[
              s.energieBtn,
              energie === level && { backgroundColor: C.rose, borderColor: C.rose },
            ]}
            onPress={() => { setEnergie(level); setSaved(false); }}
            activeOpacity={0.7}
          >
            <Text style={[
              s.energieBtnText,
              energie === level && { color: C.bg },
            ]}>
              {level === "niedrig" ? "😴" : level === "mittel" ? "🙂" : "⚡"}
            </Text>
            <Text style={[
              { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 10, color: C.muted, marginTop: 2 },
              energie === level && { color: C.bg },
            ]}>
              {level}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Blutung */}
      <Text style={s.symptomSectionTitle}>Blutung</Text>
      <View style={s.blutungRow}>
        <TouchableOpacity
          style={[s.blutungChip, !blutung && { backgroundColor: C.surface, borderColor: C.border }]}
          onPress={() => { setBlutung(undefined); setSaved(false); }}
          activeOpacity={0.7}
        >
          <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 14, color: C.brown }}>–</Text>
          <Text style={s.blutungChipText}>Keine</Text>
        </TouchableOpacity>
        {BLUTUNGS_OPTIONEN.map((opt) => {
          const isActive = blutung === opt.staerke;
          return (
            <TouchableOpacity
              key={opt.staerke}
              style={[s.blutungChip, isActive && { backgroundColor: C.pinkLight, borderColor: C.pink }]}
              onPress={() => { setBlutung(opt.staerke); setSaved(false); }}
              activeOpacity={0.7}
            >
              <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 14 }}>{opt.emoji}</Text>
              <Text style={[s.blutungChipText, isActive && { color: C.rose }]}>{opt.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Körperliche Symptome */}
      <Text style={s.symptomSectionTitle}>Körperliche Symptome</Text>
      <View style={s.symptomGrid}>
        {KOERPER_SYMPTOME.map((symptom) => {
          const isActive = koerperlich.includes(symptom);
          return (
            <TouchableOpacity
              key={symptom}
              style={[s.symptomChipSmall, isActive && { backgroundColor: C.purpleLight, borderColor: C.purple }]}
              onPress={() => toggleSymptom(symptom)}
              activeOpacity={0.7}
            >
              <Text style={[s.symptomChipSmallText, isActive && { color: C.purple }]}>{symptom}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Notiz */}
      <Text style={s.symptomSectionTitle}>Persönliche Notiz</Text>
      <TextInput
        style={s.notizInput}
        placeholder="Wie geht es dir heute? Was beschäftigt dich?"
        placeholderTextColor={C.muted}
        value={notiz}
        onChangeText={(t) => { setNotiz(t); setSaved(false); }}
        multiline
        maxLength={300}
      />

      {/* Speichern */}
      <TouchableOpacity
        style={[s.saveSymptomBtn, saved && { backgroundColor: C.green }]}
        onPress={handleSave}
        activeOpacity={0.85}
      >
        <Text style={s.saveSymptomBtnText}>
          {saved ? "✓ Gespeichert" : "Eintrag speichern"}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

// ── Kalender-Monatsansicht (Flo-Stil) ──
function MonatsKalender({
  einstellungen,
  symptome,
  onDayPress,
  selectedDate,
}: {
  einstellungen: ZyklusEinstellungen;
  symptome: SymptomEintrag[];
  onDayPress: (datum: string) => void;
  selectedDate: string;
}) {
  const [monatOffset, setMonatOffset] = useState(0);

  const { tage, monatLabel, jahrLabel } = useMemo(() => {
    const jetzt = new Date();
    const monat = new Date(jetzt.getFullYear(), jetzt.getMonth() + monatOffset, 1);
    const label = MONATE[monat.getMonth()];
    const jahr = monat.getFullYear();
    const ersterTag = monat.getDay(); // 0=So
    const letzterTag = new Date(monat.getFullYear(), monat.getMonth() + 1, 0).getDate();

    const tageArray: (ZyklusTag | null)[] = [];
    // Leere Felder vor dem 1.
    for (let i = 0; i < ersterTag; i++) tageArray.push(null);
    // Tage des Monats
    for (let d = 1; d <= letzterTag; d++) {
      const datum = new Date(monat.getFullYear(), monat.getMonth(), d);
      tageArray.push(berechneZyklusTag(datum, einstellungen));
    }
    return { tage: tageArray, monatLabel: label, jahrLabel: jahr };
  }, [monatOffset, einstellungen]);

  const heute = new Date();
  const heuteStr = datumZuString(heute);

  return (
    <View style={s.kalenderContainer}>
      {/* Monat-Navigation */}
      <View style={s.kalenderNav}>
        <TouchableOpacity onPress={() => setMonatOffset(prev => prev - 1)} activeOpacity={0.7}>
          <Text style={s.kalenderNavBtn}>‹</Text>
        </TouchableOpacity>
        <Text style={s.kalenderMonatLabel}>{monatLabel} {jahrLabel}</Text>
        <TouchableOpacity onPress={() => setMonatOffset(prev => prev + 1)} activeOpacity={0.7}>
          <Text style={s.kalenderNavBtn}>›</Text>
        </TouchableOpacity>
      </View>

      {/* Wochentage */}
      <View style={s.kalenderWochenRow}>
        {["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"].map((w) => (
          <Text key={w} style={s.kalenderWochenTag}>{w}</Text>
        ))}
      </View>

      {/* Tage-Grid */}
      <View style={s.kalenderGrid}>
        {tage.map((tag, i) => {
          if (!tag) {
            return <View key={`empty-${i}`} style={s.kalenderZelle} />;
          }
          const datumStr = datumZuString(tag.datum);
          const isHeute = datumStr === heuteStr;
          const isSelected = datumStr === selectedDate;
          const hatSymptom = symptome.some(s => s.datum === datumStr);
          const hatBlutung = symptome.find(s => s.datum === datumStr)?.blutung;

          return (
            <TouchableOpacity
              key={datumStr}
              style={[
                s.kalenderZelle,
                { backgroundColor: phaseColor(tag.phase) + "15" },
                isHeute && { borderWidth: 2, borderColor: C.rose },
                isSelected && { backgroundColor: phaseColor(tag.phase) + "35" },
              ]}
              onPress={() => onDayPress(datumStr)}
              activeOpacity={0.7}
            >
              <Text style={[
                s.kalenderZelleTag,
                isHeute && { color: C.rose, },
              ]}>
                {tag.datum.getDate()}
              </Text>
              {hatBlutung && (
                <View style={s.kalenderBlutungDot} />
              )}
              {hatSymptom && !hatBlutung && (
                <View style={[s.kalenderSymptomDot, { backgroundColor: phaseColor(tag.phase) }]} />
              )}
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Phasen-Legende */}
      <View style={s.phasenLegende}>
        {[
          { farbe: C.red, label: "Menstruation" },
          { farbe: C.green, label: "Follikel" },
          { farbe: C.orange, label: "Eisprung" },
          { farbe: C.violet, label: "Luteal" },
        ].map((p) => (
          <View key={p.label} style={s.legendeItem}>
            <View style={[s.legendeFarbDot, { backgroundColor: p.farbe }]} />
            <Text style={s.legendeItemText}>{p.label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** No legacy content hook, local health-data read or player mounts before /me succeeds. */
export default function CommunityPremiumScreen() {
  const [authorized, setAuthorized] = useState(false);
  const [checking, setChecking] = useState(true);
  const focused = useIsFocused();
  useEffect(() => subscribeCommunitySession(() => setAuthorized(false)), []);
  useFocusEffect(useCallback(() => {
    let active = true;
    let generation = 0;
    const verify = async () => {
      const current = ++generation;
      setAuthorized(false); setChecking(true);
      try { await getCommunityMe(); if (active && generation === current) setAuthorized(true); }
      catch { if (active && generation === current) setAuthorized(false); }
      finally { if (active && generation === current) setChecking(false); }
    };
    void verify();
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active") void verify();
      else { generation++; setAuthorized(false); }
    });
    const timer = setInterval(() => {
      getCommunityMe().catch(() => { if (active) setAuthorized(false); });
    }, 60_000);
    return () => { active = false; clearInterval(timer); subscription.remove(); setAuthorized(false); };
  }, []));
  if (!focused || !authorized) return (
    <Page><Section style={{ flexGrow: 1, justifyContent: "center", minHeight: 420 }}>
      {checking ? <ActivityIndicator color={C.rose} /> : <>
        <Copy style={{ textAlign: "center" }}>Dieser Bereich ist für Mitglieder.</Copy>
        <Button title="Anmelden" onPress={() => router.replace("/(tabs)/community" as any)} />
      </>}
    </Section></Page>
  );
  return <CommunityPremiumContent />;
}

function CommunityPremiumContent() {
  const [tab, setTab] = useState<"zyklus" | "kalender" | "mondkalender" | "meditation" | "mantra">("zyklus");
  const [zyklusEinstellungen, setZyklusEinstellungen] = useState<ZyklusEinstellungen | null>(null);
  const [showSetup, setShowSetup] = useState(false);
  const [setupDatum, setSetupDatum] = useState("");
  const [setupLaenge, setSetupLaenge] = useState("28");
  const [setupDauer, setSetupDauer] = useState("5");
  const [selectedDate, setSelectedDate] = useState(datumZuString(new Date()));
  const [symptome, setSymptome] = useState<SymptomEintrag[]>([]);
  const [showSymptomLog, setShowSymptomLog] = useState(false);
  const mondkalender = getPremiumMondkalender();
  const audio = usePremiumAudio();
  const [uploadedMeditationen, setUploadedMeditationen] = useState<Song[]>([]);
  const [mantraAudioUrl, setMantraAudioUrl] = useState("");

  // Zyklusdaten laden
  useEffect(() => {
    ladeZyklusEinstellungen().then((data) => {
      if (data) setZyklusEinstellungen(data);
    });
    ladeAlleSymptome().then(setSymptome);
  }, []);

  useEffect(() => {
    let active = true;
    communityRequest<any[]>("meditations.list").then(result => {
      if (active) setUploadedMeditationen(result.map(m => ({ id: String(m.id), titel: m.title, beschreibung: m.description || "", mp3Url: communityAudioReference(m), emoji: m.emoji || "", kategorie: "meditation", verfuegbar: true })));
    }).catch(() => { if (active) setUploadedMeditationen([]); });
    communityRequest<{ mantraAudioUrl: string }>("meditations.premiumMedia")
      .then(result => { if (active) setMantraAudioUrl(privateAudioReference(result.mantraAudioUrl)); })
      .catch(() => { if (active) setMantraAudioUrl(""); });
    return () => { active = false; audio.stop(); };
  }, [audio.stop]);

  const speichern = useCallback(async () => {
    if (!setupDatum || !setupDatum.match(/^\d{4}-\d{2}-\d{2}$/)) {
      if (Platform.OS === "web") {
        alert("Bitte gib ein gültiges Datum ein (JJJJ-MM-TT)");
      } else {
        Alert.alert("Ungültiges Datum", "Bitte gib ein gültiges Datum ein (JJJJ-MM-TT)");
      }
      return;
    }
    const einstellungen: ZyklusEinstellungen = {
      letztePeriodenStart: setupDatum,
      zyklusLaenge: parseInt(setupLaenge) || 28,
      periodenDauer: parseInt(setupDauer) || 5,
    };
    await speichereZyklusEinstellungen(einstellungen);
    setZyklusEinstellungen(einstellungen);
    setShowSetup(false);
  }, [setupDatum, setupLaenge, setupDauer]);

  const reloadSymptome = useCallback(async () => {
    const alle = await ladeAlleSymptome();
    setSymptome(alle);
  }, []);

  // Zyklus-Daten berechnen
  const heute = new Date();
  const heuteTag = zyklusEinstellungen ? berechneZyklusTag(heute, zyklusEinstellungen) : null;
  const uebersicht = zyklusEinstellungen ? berechneZyklusUebersicht(heute, zyklusEinstellungen) : null;

  // Ausgewählter Tag
  const selectedZyklusTag = useMemo(() => {
    if (!zyklusEinstellungen) return null;
    const d = new Date(selectedDate + "T12:00:00");
    return berechneZyklusTag(d, zyklusEinstellungen);
  }, [selectedDate, zyklusEinstellungen]);

  const selectedSymptom = useMemo(() => {
    return symptome.find(s => s.datum === selectedDate) || null;
  }, [selectedDate, symptome]);

  return (
    <ScreenContainer containerClassName="bg-[#3E0E1A]" style={{ backgroundColor: C.bg }}>
      <View style={s.frame}>
        {/* Header */}
        <View style={s.header}>
          <TouchableOpacity onPress={() => router.back()} style={s.backBtn} activeOpacity={0.7}>
            <Text style={s.backIcon}>←</Text>
          </TouchableOpacity>
          <Text style={s.headerTitle}>Inner Circle</Text>
          <View style={{ width: 40 }} />
        </View>

        {/* Premium Badge */}
        <View style={s.premiumBadge}>
          <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 22 }}>👑</Text>
          <View style={{ flex: 1 }}>
            <Text style={s.premiumTitle}>Inner Circle Inhalte</Text>
            <Text style={s.premiumSub}>Mondkalender · Meditationen · Mantra · Zyklus</Text>
          </View>
        </View>

        {/* Tab-Navigation – kompakte Chips */}
        <View style={{ flexDirection: "row", paddingHorizontal: 12, paddingBottom: 8, gap: 6, flexWrap: "wrap" }}>
          {[
            { key: "zyklus", label: "🌸 Zyklus" },
            { key: "kalender", label: "📅 Kalender" },
            { key: "mondkalender", label: "🌙 Mondphasen" },
            { key: "meditation", label: "🧘 Meditationen" },
            { key: "mantra", label: "🕊️ Tägliches Mantra" },
          ].map((t) => (
            <TouchableOpacity
              key={t.key}
              style={[{ paddingVertical: 6, paddingHorizontal: 12, borderRadius: 16, backgroundColor: tab === t.key ? C.rose + '18' : C.surface, borderWidth: 1, borderColor: tab === t.key ? C.rose + '50' : C.border }]}
              onPress={() => setTab(t.key as any)}
              activeOpacity={0.8}
            >
              <Text style={{ fontFamily: "Jost", fontWeight: "400", fontSize: 12, color: tab === t.key ? C.rose : C.muted }}>{t.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false}>

          {/* ── Zyklustracker ── */}
          {tab === "zyklus" && (
            <View style={s.content}>
              {(!zyklusEinstellungen || showSetup) ? (
                /* ── Setup ── */
                <View style={s.setupCard}>
                  <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 48, textAlign: "center", marginBottom: 12 }}>🌸</Text>
                  <Text style={s.setupTitle}>
                    {zyklusEinstellungen ? "Zyklusdaten anpassen" : "Dein Zyklustracker"}
                  </Text>
                  <Text style={s.setupSub}>
                    Gib deine Daten ein, um deinen persönlichen Zyklus zu verfolgen und mit den Mondphasen zu verbinden.
                  </Text>

                  <View style={s.inputGroup}>
                    <Text style={s.inputLabel}>Letzter Periodenstart</Text>
                    <TextInput
                      style={s.input}
                      placeholder="JJJJ-MM-TT (z.B. 2026-03-01)"
                      placeholderTextColor={C.muted}
                      value={setupDatum}
                      onChangeText={setSetupDatum}
                      returnKeyType="done"
                    />
                  </View>

                  <View style={{ flexDirection: "row", gap: 12 }}>
                    <View style={[s.inputGroup, { flex: 1 }]}>
                      <Text style={s.inputLabel}>Zykluslänge</Text>
                      <TextInput
                        style={s.input}
                        placeholder="28"
                        placeholderTextColor={C.muted}
                        value={setupLaenge}
                        onChangeText={setSetupLaenge}
                        keyboardType="number-pad"
                        returnKeyType="done"
                      />
                    </View>
                    <View style={[s.inputGroup, { flex: 1 }]}>
                      <Text style={s.inputLabel}>Periodendauer</Text>
                      <TextInput
                        style={s.input}
                        placeholder="5"
                        placeholderTextColor={C.muted}
                        value={setupDauer}
                        onChangeText={setSetupDauer}
                        keyboardType="number-pad"
                        returnKeyType="done"
                      />
                    </View>
                  </View>

                  <TouchableOpacity style={s.saveBtn} onPress={speichern} activeOpacity={0.85}>
                    <Text style={s.saveBtnText}>Speichern & Starten</Text>
                  </TouchableOpacity>

                  {zyklusEinstellungen && (
                    <TouchableOpacity style={s.cancelBtn} onPress={() => setShowSetup(false)} activeOpacity={0.8}>
                      <Text style={s.cancelBtnText}>Abbrechen</Text>
                    </TouchableOpacity>
                  )}
                </View>
              ) : (
                <>
                  {/* ── Tagesansicht ── */}
                  {heuteTag && uebersicht && (
                    <>
                      {/* Großer Tageskreis */}
                      <ZyklusKreis
                        zyklusTag={uebersicht.aktuellerTag}
                        zyklusLaenge={zyklusEinstellungen.zyklusLaenge}
                        phase={heuteTag.phase}
                        mondEmoji={heuteTag.mondEmoji}
                      />

                      {/* Spiritueller Tipp */}
                      <View style={[s.tippCard, { borderLeftColor: phaseColor(heuteTag.phase) }]}>
                        <Text style={s.tippTitle}>Dein Seelentipp für heute</Text>
                        <Text style={s.tippText}>{heuteTag.synchronisationTipp || heuteTag.phase.beschreibung}</Text>
                      </View>

                      {/* Schnellinfo-Karten */}
                      <View style={s.quickInfoRow}>
                        <View style={s.quickInfoCard}>
                          <Text style={s.quickInfoEmoji}>🩸</Text>
                          <Text style={s.quickInfoLabel}>Nächste Periode</Text>
                          <Text style={s.quickInfoValue}>in {uebersicht.tageZurNaechstenPeriode} Tagen</Text>
                        </View>
                        <View style={s.quickInfoCard}>
                          <Text style={s.quickInfoEmoji}>{uebersicht.naechstePhase.emoji}</Text>
                          <Text style={s.quickInfoLabel}>{uebersicht.naechstePhase.label}</Text>
                          <Text style={s.quickInfoValue}>in {uebersicht.tageZurNaechstenPhase} Tagen</Text>
                        </View>
                      </View>

                      {/* Mond-Synchronisation */}
                      <View style={[s.syncCard, { borderColor: getSyncFarbe(heuteTag.synchronisation) + "40" }]}>
                        <View style={s.syncHeader}>
                          <View style={s.syncIcons}>
                            <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 22 }}>{heuteTag.phase.emoji}</Text>
                            <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 14, color: C.muted }}>⟷</Text>
                            <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 22 }}>{heuteTag.mondEmoji}</Text>
                          </View>
                          <View style={[s.syncBadge, { backgroundColor: getSyncFarbe(heuteTag.synchronisation) + "20" }]}>
                            <View style={[s.syncDot, { backgroundColor: getSyncFarbe(heuteTag.synchronisation) }]} />
                            <Text style={[s.syncBadgeText, { color: getSyncFarbe(heuteTag.synchronisation) }]}>
                              {getSyncLabel(heuteTag.synchronisation)}
                            </Text>
                          </View>
                        </View>
                        <Text style={s.syncTitle}>
                          {heuteTag.phase.label} + {heuteTag.mondphase}
                        </Text>
                        <Text style={s.syncTipp}>{heuteTag.synchronisationTipp}</Text>
                      </View>

                      {/* Symptom-Logging Button */}
                      <TouchableOpacity
                        style={s.logSymptomBtn}
                        onPress={() => {
                          setSelectedDate(datumZuString(heute));
                          setShowSymptomLog(!showSymptomLog);
                        }}
                        activeOpacity={0.85}
                      >
                        <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 22 }}>📝</Text>
                        <View style={{ flex: 1 }}>
                          <Text style={s.logSymptomTitle}>
                            {showSymptomLog ? "Eintrag schließen" : "Wie fühlst du dich heute?"}
                          </Text>
                          <Text style={s.logSymptomSub}>Stimmung, Energie & Symptome tracken</Text>
                        </View>
                        <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 18, color: C.rose }}>{showSymptomLog ? "▲" : "▼"}</Text>
                      </TouchableOpacity>

                      {/* Symptom-Logger */}
                      {showSymptomLog && (
                        <SymptomLogger
                          datum={datumZuString(heute)}
                          onSave={reloadSymptome}
                        />
                      )}

                      {/* Einstellungen */}
                      <TouchableOpacity
                        style={s.editBtn}
                        onPress={() => {
                          setSetupDatum(zyklusEinstellungen.letztePeriodenStart);
                          setSetupLaenge(String(zyklusEinstellungen.zyklusLaenge));
                          setSetupDauer(String(zyklusEinstellungen.periodenDauer));
                          setShowSetup(true);
                        }}
                        activeOpacity={0.8}
                      >
                        <Text style={s.editBtnText}>⚙️ Zyklusdaten anpassen</Text>
                      </TouchableOpacity>
                    </>
                  )}
                </>
              )}
            </View>
          )}

          {/* ══════════════════════════════════════════════ */}
          {/* ── KALENDER-ANSICHT (FLO-STIL) ── */}
          {/* ══════════════════════════════════════════════ */}
          {tab === "kalender" && (
            <View style={s.content}>
              {!zyklusEinstellungen ? (
                <View style={s.infoBox}>
                  <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 28, marginBottom: 8 }}>📅</Text>
                  <Text style={s.infoBoxTitle}>Zyklus einrichten</Text>
                  <Text style={s.infoBoxText}>
                    Richte zuerst deinen Zyklustracker ein, um den Kalender zu nutzen.
                  </Text>
                  <TouchableOpacity
                    style={[s.saveBtn, { marginTop: 12 }]}
                    onPress={() => setTab("zyklus")}
                    activeOpacity={0.85}
                  >
                    <Text style={s.saveBtnText}>Zum Zyklustracker →</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <>
                  {/* Monatskalender */}
                  <MonatsKalender
                    einstellungen={zyklusEinstellungen}
                    symptome={symptome}
                    onDayPress={(datum) => setSelectedDate(datum)}
                    selectedDate={selectedDate}
                  />

                  {/* Ausgewählter Tag – Details */}
                  {selectedZyklusTag && (
                    <View style={[s.selectedDayCard, { borderLeftColor: phaseColor(selectedZyklusTag.phase) }]}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 10 }}>
                        <View style={[s.dayCircle, { backgroundColor: phaseColor(selectedZyklusTag.phase) + "20" }]}>
                          <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 22 }}>{selectedZyklusTag.phase.emoji}</Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={s.selectedDayTitle}>
                            {new Date(selectedDate + "T12:00:00").toLocaleDateString("de-DE", {
                              weekday: "long", day: "numeric", month: "long",
                            })}
                          </Text>
                          <Text style={[s.selectedDayPhase, { color: phaseColor(selectedZyklusTag.phase) }]}>
                            {selectedZyklusTag.phase.label} · Tag {selectedZyklusTag.zyklusTag}
                          </Text>
                        </View>
                        <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 22 }}>{selectedZyklusTag.mondEmoji}</Text>
                      </View>

                      {/* Symptome des Tages */}
                      {selectedSymptom ? (
                        <View style={s.daySymptomSummary}>
                          {selectedSymptom.stimmung && (
                            <View style={s.daySymptomRow}>
                              <Text style={s.daySymptomLabel}>Stimmung:</Text>
                              <Text style={s.daySymptomValue}>
                                {selectedSymptom.stimmung ? (STIMMUNGEN.find((s: any) => s.typ === selectedSymptom.stimmung)?.emoji || "") : ""}
                              </Text>
                            </View>
                          )}
                          {selectedSymptom.energie && (
                            <View style={s.daySymptomRow}>
                              <Text style={s.daySymptomLabel}>Energie:</Text>
                              <Text style={s.daySymptomValue}>
                                {selectedSymptom.energie === "hoch" ? "●●●●●" : selectedSymptom.energie === "mittel" ? "●●●○○" : "●○○○○"}
                              </Text>
                            </View>
                          )}
                          {selectedSymptom.blutung && (
                            <View style={s.daySymptomRow}>
                              <Text style={s.daySymptomLabel}>Blutung:</Text>
                              <Text style={s.daySymptomValue}>
                                {BLUTUNGS_OPTIONEN.find((b: any) => b.staerke === selectedSymptom.blutung)?.label || ""}
                              </Text>
                            </View>
                          )}
                          {selectedSymptom.symptome && selectedSymptom.symptome.length > 0 && (
                            <View style={s.daySymptomRow}>
                              <Text style={s.daySymptomLabel}>Symptome:</Text>
                              <Text style={s.daySymptomValue}>{selectedSymptom.symptome.join(", ")}</Text>
                            </View>
                          )}
                          {selectedSymptom.notiz && (
                            <Text style={s.dayNotiz}>"{selectedSymptom.notiz}"</Text>
                          )}
                        </View>
                      ) : (
                        <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 13, color: C.muted, fontStyle: "italic" }}>
                          Noch keine Einträge für diesen Tag
                        </Text>
                      )}

                      {/* Symptom für diesen Tag loggen */}
                      <TouchableOpacity
                        style={s.logDayBtn}
                        onPress={() => {
                          setTab("zyklus");
                          setShowSymptomLog(true);
                        }}
                        activeOpacity={0.85}
                      >
                        <Text style={s.logDayBtnText}>
                          {selectedSymptom ? "Eintrag bearbeiten" : "Eintrag hinzufügen"}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </>
              )}
            </View>
          )}

          {/* ══════════════════════════════════════════════ */}
          {/* ── MONDKALENDER PREMIUM ── */}
          {/* ══════════════════════════════════════════════ */}
          {tab === "mondkalender" && (
            <View style={s.content}>
              <Text style={s.sectionTitle}>Mondphasen-Kalender 2026</Text>
              <Text style={s.sectionSub}>Alle exakten Mondphasen (astronomisch verifiziert)</Text>

              {mondkalender.map((event, i) => {
                const isVollmond = event.phase === "Vollmond";
                const isNeumond = event.phase === "Neumond";
                return (
                  <View key={i} style={[
                    s.eventCard,
                    isVollmond && s.eventCardGold,
                    isNeumond && s.eventCardDark,
                    event.istVergangen && { opacity: 0.5 },
                  ]}>
                    <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 28, marginRight: 12 }}>{event.emoji}</Text>
                    <View style={s.eventLeft}>
                      <Text style={[s.eventPhase, isVollmond && { color: C.gold }, isNeumond && { color: C.muted }]}>
                        {event.phase}
                      </Text>
                      <Text style={s.eventDatum}>{event.datum}</Text>
                      <Text style={s.eventTierkreis}>{event.tierkreis}</Text>
                      <Text style={{ color: C.muted, fontFamily: "Jost-Light", fontWeight: "400", fontSize: 12, marginTop: 2 }}>{event.zeit}</Text>
                    </View>
                    {event.besonderheit ? (
                      <View style={[s.eventBadge, isVollmond && { backgroundColor: C.goldLight }]}>
                        <Text style={[s.eventBadgeText, isVollmond && { color: C.brown }]}>{event.besonderheit}</Text>
                      </View>
                    ) : null}
                  </View>
                );
              })}

              <View style={s.highlightCard}>
                <Text style={s.highlightTitle}>Nächster Vollmond</Text>
                <Text style={s.highlightDate}>
                  {getNextVollmond().toLocaleDateString("de-DE", {
                    weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Berlin",
                  })}
                </Text>
              </View>
              <View style={s.highlightCard}>
                <Text style={s.highlightTitle}>Nächster Neumond</Text>
                <Text style={s.highlightDate}>
                  {getNextNeumond().toLocaleDateString("de-DE", {
                    weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Berlin",
                  })}
                </Text>
              </View>
            </View>
          )}

          {/* ══════════════════════════════════════════════ */}
          {/* ── EXKLUSIVE MEDITATIONEN ── */}
          {/* ══════════════════════════════════════════════ */}
          {tab === "meditation" && (
            <View style={s.content}>
              <Text style={s.sectionTitle}>Exklusive Meditationen</Text>
              <Text style={s.sectionSub}>
                Geführte Meditationen von der Seelenplanerin – speziell für deinen spirituellen Weg.
              </Text>

              {uploadedMeditationen.length > 0 && uploadedMeditationen.map((med) => {
                const isActive = audio.currentUrl === med.mp3Url;
                return (
                  <TouchableOpacity
                    key={med.id}
                    style={[s.meditationCard, isActive && { backgroundColor: C.roseLight, borderColor: C.rose }]}
                    onPress={() => {
                      if (med.mp3Url) audio.play(med.mp3Url);
                      else if (med.spotifyUrl) Linking.openURL(med.spotifyUrl);
                    }}
                    activeOpacity={0.85}
                  >
                    <View style={s.meditationEmoji}>
                      <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 28 }}>{med.emoji}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.meditationTitel}>{med.titel}</Text>
                      <Text style={s.meditationBeschreibung}>{med.beschreibung}</Text>
                      {med.mp3Url && (
                        <View style={{ flexDirection: "row", gap: 6, marginTop: 4 }}>
                          <View style={{ backgroundColor: C.roseLight, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 }}>
                            <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 10, color: C.rose, }}>🎧 In-App abspielen</Text>
                          </View>
                        </View>
                      )}
                    </View>
                    <View style={[{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.rose, alignItems: "center", justifyContent: "center" }, isActive && audio.isPlaying && { backgroundColor: C.gold }]}>
                      {audio.loading && isActive ? (
                        <ActivityIndicator size="small" color={C.bg} />
                      ) : (
                        <Text style={{ color: C.bg, fontFamily: "Jost-Light", fontWeight: "400", fontSize: 16 }}>{isActive && audio.isPlaying ? "⏸" : "▶"}</Text>
                      )}
                    </View>
                  </TouchableOpacity>
                );
              })}

              {audio.isPlaying && (
                <View style={{ backgroundColor: C.bg, borderRadius: 12, padding: 12, marginBottom: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: C.brown, fontFamily: "Jost-Light", fontWeight: "400", fontSize: 12 }}>🎧 Meditation läuft...</Text>
                    <View style={{ height: 3, backgroundColor: C.border, borderRadius: 2, marginTop: 6, overflow: "hidden" }}>
                      <View style={{ height: "100%", backgroundColor: C.gold, borderRadius: 2, width: `${audio.progress * 100}%` }} />
                    </View>
                  </View>
                  <TouchableOpacity onPress={audio.stop} style={{ marginLeft: 12 }} activeOpacity={0.7}>
                    <Text style={{ color: C.gold, fontFamily: "Jost-Light", fontWeight: "400", fontSize: 14, }}>■ Stop</Text>
                  </TouchableOpacity>
                </View>
              )}


            </View>
          )}

          {/* ══════════════════════════════════════════════ */}
          {/* ── TÄGLICHES MANTRA ── */}
          {/* ══════════════════════════════════════════════ */}
          {tab === "mantra" && (
            <View style={s.content}>
              <View style={{ alignItems: "center", marginBottom: 20 }}>
                <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 48, marginBottom: 12 }}>🕊️</Text>
                <Text style={s.sectionTitle}>Tägliches Mantra</Text>
                <Text style={s.sectionSub}>
                  Starte jeden Morgen mit dieser kraftvollen Affirmation. Lass die Worte tief in deine Seele sinken und spüre, wie sich deine Energie verändert.
                </Text>
              </View>

              <TouchableOpacity
                style={[s.meditationCard, audio.currentUrl === mantraAudioUrl && { backgroundColor: C.roseLight, borderColor: C.rose }]}
                disabled={!mantraAudioUrl}
                onPress={() => { if (mantraAudioUrl) void audio.play(mantraAudioUrl); }}
                activeOpacity={0.85}
              >
                <View style={s.meditationEmoji}>
                  <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 28 }}>🕊️</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.meditationTitel}>Morgen-Affirmation</Text>
                  <Text style={s.meditationBeschreibung}>Kraftvolle Ich-bin-Affirmationen für Glück, Fülle und innere Stärke</Text>
                  <View style={{ flexDirection: "row", gap: 6, marginTop: 4 }}>
                    <View style={{ backgroundColor: C.roseLight, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 }}>
                      <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 10, color: C.rose, }}>🎧 In-App abspielen</Text>
                    </View>
                    <View style={{ backgroundColor: C.goldLight, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 }}>
                      <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 10, color: C.gold, }}>10 Min</Text>
                    </View>
                  </View>
                </View>
                <View style={[{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.rose, alignItems: "center", justifyContent: "center" }, audio.currentUrl === mantraAudioUrl && audio.isPlaying && { backgroundColor: C.gold }]}>
                  {audio.loading && audio.currentUrl === mantraAudioUrl ? (
                    <ActivityIndicator size="small" color={C.bg} />
                  ) : (
                    <Text style={{ color: C.bg, fontFamily: "Jost-Light", fontWeight: "400", fontSize: 16 }}>{audio.currentUrl === mantraAudioUrl && audio.isPlaying ? "⏸" : "▶"}</Text>
                  )}
                </View>
              </TouchableOpacity>

              {audio.isPlaying && audio.currentUrl === mantraAudioUrl && (
                <View style={{ backgroundColor: C.bg, borderRadius: 12, padding: 12, marginBottom: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: C.brown, fontFamily: "Jost-Light", fontWeight: "400", fontSize: 12 }}>🎧 Mantra läuft...</Text>
                    <View style={{ height: 3, backgroundColor: C.border, borderRadius: 2, marginTop: 6, overflow: "hidden" }}>
                      <View style={{ height: "100%", backgroundColor: C.gold, borderRadius: 2, width: `${audio.progress * 100}%` }} />
                    </View>
                  </View>
                  <TouchableOpacity onPress={audio.stop} style={{ marginLeft: 12 }} activeOpacity={0.7}>
                    <Text style={{ color: C.gold, fontFamily: "Jost-Light", fontWeight: "400", fontSize: 14, }}>■ Stop</Text>
                  </TouchableOpacity>
                </View>
              )}

              <View style={s.infoBox}>
                <Text style={{ fontFamily: "Jost-Light", fontWeight: "400", fontSize: 18, marginBottom: 8 }}>✨</Text>
                <Text style={s.infoBoxTitle}>So nutzt du das Mantra</Text>
                <Text style={s.infoBoxText}>
                  Höre dir diese Affirmation jeden Morgen an – am besten direkt nach dem Aufwachen. Schließe die Augen, atme tief ein und lass die Worte auf dich wirken. Mit der Zeit verändert sich deine Energie spürbar.
                </Text>
              </View>
            </View>
          )}

          <View style={{ height: 40 }} />
        </ScrollView>
      </View>
    </ScreenContainer>
  );
}

const s = StyleSheet.create({
  frame: { flex: 1, width: "100%", maxWidth: 860, alignSelf: "center", backgroundColor: C.bg },
  header: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 16, paddingTop: 16, paddingBottom: 12,
  },
  backBtn: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: C.roseLight,
    alignItems: "center", justifyContent: "center",
  },
  backIcon: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 20, color: C.rose },
  headerTitle: { fontFamily: "CormorantGaramond", fontWeight: "400", fontSize: 32, color: C.brown, letterSpacing: 1 },

  premiumBadge: {
    marginHorizontal: 16, marginBottom: 12,
    backgroundColor: C.roseLight, borderRadius: 16, padding: 16,
    flexDirection: "row", alignItems: "center", gap: 12,
    borderWidth: 1, borderColor: C.rose + "30",
  },
  premiumTitle: { fontFamily: "CormorantGaramond", fontWeight: "400", fontSize: 25, color: C.brown },
  premiumSub: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 12, color: C.muted },

  tabScrollRow: {
    paddingHorizontal: 16, gap: 8, paddingBottom: 10, flexDirection: "row",
  },
  tab: {
    paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20,
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
  },
  tabActive: {
    backgroundColor: C.rose + "18", borderColor: C.rose + "50",
  },
  tabText: { fontFamily: "Jost", fontWeight: "400", fontSize: 13, color: C.muted, },
  tabTextActive: { color: C.rose, },

  content: { paddingHorizontal: 16 },
  sectionTitle: { fontFamily: "CormorantGaramond", fontWeight: "400", fontSize: 30, color: C.brown, marginBottom: 6 },
  sectionSub: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 14, color: C.muted, lineHeight: 21, marginBottom: 16 },

  // ── Setup ──
  setupCard: {
    backgroundColor: C.card, borderRadius: 20, padding: 24, marginBottom: 16,
    borderWidth: 1, borderColor: C.border,
  },
  setupTitle: { fontFamily: "CormorantGaramond", fontWeight: "400", fontSize: 32, color: C.brown, marginBottom: 8, textAlign: "center" },
  setupSub: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 14, color: C.muted, lineHeight: 21, marginBottom: 24, textAlign: "center" },
  inputGroup: { marginBottom: 16 },
  inputLabel: { fontFamily: "Jost", fontWeight: "400", fontSize: 13, color: C.brownMid, marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.5 },
  input: {
    backgroundColor: C.surface, borderRadius: 12, padding: 14, fontFamily: "Jost-Light", fontWeight: "400", fontSize: 16,
    color: C.brown, borderWidth: 1, borderColor: C.border,
  },
  saveBtn: {
    backgroundColor: C.rose, borderRadius: 99, paddingVertical: 16, alignItems: "center",
    marginTop: 4,
  },
  saveBtnText: { color: "#F4E6E2", fontFamily: "Jost", fontWeight: "400", fontSize: 16, },
  cancelBtn: { borderRadius: 99, paddingVertical: 12, alignItems: "center", marginTop: 8 },
  cancelBtnText: { color: "#F4E6E2", fontFamily: "Jost", fontWeight: "400", fontSize: 14, },

  // ── Tipp-Karte ──
  tippCard: {
    backgroundColor: C.card, borderRadius: 16, padding: 16, marginBottom: 12,
    borderWidth: 1, borderColor: C.border, borderLeftWidth: 4,
  },
  tippTitle: { fontFamily: "CormorantGaramond", fontWeight: "400", fontSize: 24, color: C.brown, marginBottom: 6 },
  tippText: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 14, color: C.brownMid, lineHeight: 22 },

  // ── Schnellinfo ──
  quickInfoRow: { flexDirection: "row", gap: 10, marginBottom: 12 },
  quickInfoCard: {
    flex: 1, backgroundColor: C.card, borderRadius: 16, padding: 14,
    borderWidth: 1, borderColor: C.border, alignItems: "center",
  },
  quickInfoEmoji: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 22, marginBottom: 6 },
  quickInfoLabel: { fontFamily: "Jost", fontWeight: "400", fontSize: 11, color: C.muted, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 4 },
  quickInfoValue: { fontFamily: "Jost", fontWeight: "400", fontSize: 14, color: C.brown, textAlign: "center" },

  // ── Sync-Karte ──
  syncCard: {
    backgroundColor: C.card, borderRadius: 20, padding: 18, marginBottom: 12,
    borderWidth: 1.5,
  },
  syncHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 },
  syncIcons: { flexDirection: "row", alignItems: "center", gap: 8 },
  syncBadge: {
    flexDirection: "row", alignItems: "center", gap: 6,
    borderRadius: 10, paddingHorizontal: 10, paddingVertical: 5,
  },
  syncDot: { width: 8, height: 8, borderRadius: 4 },
  syncBadgeText: { fontFamily: "Jost", fontWeight: "400", fontSize: 12, },
  syncTitle: { fontFamily: "CormorantGaramond", fontWeight: "400", fontSize: 25, color: C.brown, marginBottom: 6 },
  syncTipp: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 14, color: C.brownMid, lineHeight: 21 },

  // ── Symptom-Logging Button ──
  logSymptomBtn: {
    flexDirection: "row", alignItems: "center", gap: 12,
    backgroundColor: C.roseLight, borderRadius: 16, padding: 16, marginBottom: 12,
    borderWidth: 1, borderColor: C.rose + "30",
  },
  logSymptomTitle: { fontFamily: "CormorantGaramond", fontWeight: "400", fontSize: 23, color: C.brown },
  logSymptomSub: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 12, color: C.muted, marginTop: 2 },

  // ── Symptom-Container ──
  symptomContainer: {
    backgroundColor: C.card, borderRadius: 20, padding: 18, marginBottom: 16,
    borderWidth: 1, borderColor: C.border,
  },
  symptomSectionTitle: {
    fontFamily: "CormorantGaramond", fontWeight: "400", fontSize: 24, color: C.brown, marginBottom: 10, marginTop: 8,
  },
  symptomGrid: {
    flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 8,
  },
  symptomChip: {
    flexDirection: "row", alignItems: "center", gap: 6,
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20,
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
  },
  symptomChipText: { fontFamily: "Jost", fontWeight: "400", fontSize: 13, color: C.brownMid, },
  symptomChipSmall: {
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16,
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
  },
  symptomChipSmallText: { fontFamily: "Jost", fontWeight: "400", fontSize: 12, color: C.brownMid, },

  // ── Energie ──
  energieRow: { flexDirection: "row", gap: 8, marginBottom: 8 },
  energieBtn: {
    flex: 1, alignItems: "center", paddingVertical: 10, borderRadius: 12,
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
  },
  energieBtnText: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 20 },

  // ── Blutung ──
  blutungRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 8 },
  blutungChip: {
    flexDirection: "row", alignItems: "center", gap: 6,
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16,
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
  },
  blutungChipText: { fontFamily: "Jost", fontWeight: "400", fontSize: 12, color: C.brownMid, },

  // ── Notiz ──
  notizInput: {
    backgroundColor: C.surface, borderRadius: 12, padding: 14, fontFamily: "Jost-Light", fontWeight: "400", fontSize: 14,
    color: C.brown, borderWidth: 1, borderColor: C.border,
    minHeight: 80, textAlignVertical: "top", marginBottom: 12,
  },

  // ── Save Symptom ──
  saveSymptomBtn: {
    backgroundColor: C.rose, borderRadius: 99, paddingVertical: 14, alignItems: "center",
  },
  saveSymptomBtnText: { color: "#F4E6E2", fontFamily: "Jost", fontWeight: "400", fontSize: 15, },

  // ── Edit Button ──
  editBtn: {
    borderRadius: 99, paddingVertical: 14, alignItems: "center",
    borderWidth: 1, borderColor: C.border, marginTop: 8, marginBottom: 8,
  },
  editBtnText: { color: "#F4E6E2", fontFamily: "Jost", fontWeight: "400", fontSize: 14, },

  // ── Kalender ──
  kalenderContainer: {
    backgroundColor: C.card, borderRadius: 20, padding: 16, marginBottom: 16,
    borderWidth: 1, borderColor: C.border,
  },
  kalenderNav: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    marginBottom: 16,
  },
  kalenderNavBtn: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 28, color: C.rose, paddingHorizontal: 12 },
  kalenderMonatLabel: { fontFamily: "CormorantGaramond", fontWeight: "400", fontSize: 28, color: C.brown },
  kalenderWochenRow: { flexDirection: "row", marginBottom: 8 },
  kalenderWochenTag: {
    flex: 1, textAlign: "center", fontFamily: "Jost", fontWeight: "400", fontSize: 12, color: C.muted, textTransform: "uppercase",
  },
  kalenderGrid: { flexDirection: "row", flexWrap: "wrap" },
  kalenderZelle: {
    width: `${100 / 7}%`, aspectRatio: 1, alignItems: "center", justifyContent: "center",
    borderRadius: 8, marginBottom: 2,
  },
  kalenderZelleTag: { fontFamily: "Jost", fontWeight: "400", fontSize: 14, color: C.brown },
  kalenderBlutungDot: {
    width: 6, height: 6, borderRadius: 3, backgroundColor: C.red,
    position: "absolute", bottom: 4,
  },
  kalenderSymptomDot: {
    width: 5, height: 5, borderRadius: 2.5,
    position: "absolute", bottom: 4,
  },
  phasenLegende: {
    flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 12,
    justifyContent: "center",
  },
  legendeItem: { flexDirection: "row", alignItems: "center", gap: 4 },
  legendeFarbDot: { width: 10, height: 10, borderRadius: 5 },
  legendeItemText: { fontFamily: "Jost", fontWeight: "400", fontSize: 11, color: C.muted, },

  // ── Selected Day ──
  selectedDayCard: {
    backgroundColor: C.card, borderRadius: 16, padding: 16, marginBottom: 12,
    borderWidth: 1, borderColor: C.border, borderLeftWidth: 4,
  },
  dayCircle: {
    width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center",
  },
  selectedDayTitle: { fontFamily: "CormorantGaramond", fontWeight: "400", fontSize: 24, color: C.brown },
  selectedDayPhase: { fontFamily: "Jost", fontWeight: "400", fontSize: 13, marginTop: 2 },
  daySymptomSummary: { marginTop: 8 },
  daySymptomRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 4 },
  daySymptomLabel: { fontFamily: "Jost", fontWeight: "400", fontSize: 12, color: C.muted, width: 70 },
  daySymptomValue: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 13, color: C.brown, flex: 1 },
  dayNotiz: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 13, color: C.brownMid, fontStyle: "italic", marginTop: 6, lineHeight: 19 },
  logDayBtn: {
    backgroundColor: C.roseLight, borderRadius: 99, paddingVertical: 10, alignItems: "center",
    marginTop: 10, borderWidth: 1, borderColor: C.rose + "30",
  },
  logDayBtnText: { fontFamily: "Jost", fontWeight: "400", fontSize: 13, color: "#F4E6E2" },

  // ── Mondkalender Events ──
  eventCard: {
    backgroundColor: C.card, borderRadius: 14, padding: 14, marginBottom: 8,
    borderWidth: 1, borderColor: C.border, flexDirection: "row", alignItems: "center",
    justifyContent: "space-between",
  },
  eventCardGold: { backgroundColor: C.goldLight, borderColor: C.gold + "40" },
  eventCardDark: { backgroundColor: C.surface },
  eventLeft: { flex: 1 },
  eventPhase: { fontFamily: "CormorantGaramond", fontWeight: "400", fontSize: 24, color: C.brown, marginBottom: 2 },
  eventDatum: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 13, color: C.brownMid },
  eventTierkreis: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 12, color: C.muted, marginTop: 2 },
  eventBadge: { backgroundColor: C.roseLight, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4, maxWidth: 140 },
  eventBadgeText: { fontFamily: "Jost", fontWeight: "400", fontSize: 10, color: C.rose, textAlign: "center" },

  highlightCard: {
    backgroundColor: C.goldLight, borderRadius: 16, padding: 18, marginTop: 8, marginBottom: 8,
    borderWidth: 1, borderColor: C.gold + "40", alignItems: "center",
  },
  highlightTitle: { fontFamily: "Jost", fontWeight: "400", fontSize: 13, color: C.gold, letterSpacing: 1, marginBottom: 4, textTransform: "uppercase" },
  highlightDate: { fontFamily: "CormorantGaramond", fontWeight: "400", fontSize: 26, color: C.brown, textAlign: "center" },

  // ── Info Box ──
  infoBox: {
    backgroundColor: C.roseLight, borderRadius: 16, padding: 18, marginTop: 12,
    borderWidth: 1, borderColor: C.rose + "30", alignItems: "center",
  },
  infoBoxTitle: { fontFamily: "CormorantGaramond", fontWeight: "400", fontSize: 24, color: C.brown, marginBottom: 6, textAlign: "center" },
  infoBoxText: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 13, color: C.brownMid, lineHeight: 20, textAlign: "center" },

  // ── Meditationen ──
  meditationCard: {
    flexDirection: "row", alignItems: "center", backgroundColor: C.card,
    borderRadius: 16, padding: 14, marginBottom: 10,
    borderWidth: 1, borderColor: C.border,
  },
  meditationEmoji: {
    width: 52, height: 52, borderRadius: 26, backgroundColor: C.roseLight,
    alignItems: "center", justifyContent: "center", marginRight: 14,
  },
  meditationTitel: { fontFamily: "CormorantGaramond", fontWeight: "400", fontSize: 24, color: C.brown },
  meditationBeschreibung: { fontFamily: "Jost-Light", fontWeight: "400", fontSize: 12, color: C.muted, marginTop: 2, lineHeight: 17 },
});
