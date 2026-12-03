import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { Image } from 'expo-image';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { Button, C, Copy, Heading, Hero, Label, Page, Section, Tile, ds } from '@/components/seelen-design';
import { OfferSection } from '@/components/seelen-offer';
import { cardImages, photos } from '@/data/redesign/images';
import { dayDate, EVENING_TASK, PlanAnswers, PLAN_DISCLAIMER, planTexts, resultFor, taskForDay, testCardNumbers, unlockedDays } from '@/lib/seelenplan';
import { useSeelenplan } from '@/lib/use-seelenplan';
import { usePublicMeditations } from '@/lib/public-meditations';
import { APPOINTMENT, openExternal } from '@/lib/seelen-links';
import { WebinarCard } from '@/components/webinar-card';
const DRAFT_KEY = 'seelenplanerin_seelenplan_entwurf_v1';
const questionImages = [photos['seelenplan-meer'], photos['frage-nacht'], photos['start-heute'], photos['mit-lara'], photos['ich']];

export default function SeelenplanScreen() {
  const { plan, loading, error, reload, save, toggle, today } = useSeelenplan();
  const { items: meditations } = usePublicMeditations();
  const [wizard, setWizard] = useState(false);
  const [step, setStep] = useState(-1);
  const [answers, setAnswers] = useState<Partial<PlanAnswers>>({});
  const [saveError, setSaveError] = useState(false);
  const [saving, setSaving] = useState(false);
  const cardOrder = useMemo(() => {
    const keys = Object.keys(planTexts.K) as PlanAnswers['karte'][];
    for (let i = keys.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [keys[i], keys[j]] = [keys[j], keys[i]]; }
    return keys;
  }, [wizard]);
  useEffect(() => {
    AsyncStorage.getItem(DRAFT_KEY).then(raw => { if (!raw) return; const d = JSON.parse(raw); if (d && d.step >= 0 && d.step <= 5) { setAnswers(d.answers || {}); setStep(d.step); } }).catch(() => {});
  }, []);
  const begin = async () => { setWizard(true); setStep(0); setAnswers({}); setSaveError(false); await AsyncStorage.setItem(DRAFT_KEY, JSON.stringify({ answers: {}, step: 0 })); };
  const choose = async (key: string, value: string) => {
    const next = { ...answers, [key]: value };
    setAnswers(next); setSaveError(false);
    if (step < 5) { const nextStep = step + 1; setStep(nextStep); try { await AsyncStorage.setItem(DRAFT_KEY, JSON.stringify({ answers: next, step: nextStep })); } catch { setSaveError(true); } }
    else {
      setSaving(true);
      try { await save(next as PlanAnswers); await AsyncStorage.setItem(DRAFT_KEY, JSON.stringify({ completed: true })); setWizard(false); setStep(-1); } catch { setSaveError(true); } finally { setSaving(false); }
    }
  };
  if (loading) return <Page><Section><ActivityIndicator color={C.bordeaux} /></Section></Page>;
  if (error) return <Page><Section><Heading>Dein Seelenplan</Heading><Copy>Dein gespeicherter Plan konnte gerade nicht gelesen werden. Es wurde nichts überschrieben.</Copy><Button title="Erneut versuchen" onPress={() => { void reload(); }} /></Section></Page>;

  if ((!plan || wizard) && step >= 0) {
    const question = planTexts.F[step]; const id = question[0] as string; const title = question[1] as string;
    const options = question[2] as string[][] | null;
    return <Page>
      <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 6, now: step + 1 }} style={{ height: 4, backgroundColor: C.puder }}><View style={{ height: 4, backgroundColor: C.bordeaux, width: `${(step + 1) / 6 * 100}%` }} /></View>
      {options && <Image source={questionImages[step]} style={{ width: '100%', maxWidth: 375, alignSelf: 'center', height: 276 }} contentFit="cover" contentPosition={{ top: '20%', left: '50%' }} />}
      <Section><Label>{step + 1} von 6</Label><Heading>{title}</Heading>
        {options ? <FlatList scrollEnabled={false} data={options} keyExtractor={item => item[0]} ItemSeparatorComponent={() => <View style={{ height: 10 }} />} renderItem={({ item }) => <Pressable accessibilityRole="button" onPress={() => { void choose(id, item[0]); }} style={({ pressed }) => ({ borderRadius: 22, paddingVertical: 16, paddingHorizontal: 20, backgroundColor: pressed ? C.puder : C.rosa })}><Copy>{item[1]}</Copy></Pressable>} /> : <>
          <FlatList scrollEnabled={false} data={cardOrder} numColumns={3} columnWrapperStyle={{ gap: 12 }} contentContainerStyle={{ gap: 12 }} keyExtractor={item => item} renderItem={({ item, index }) => <Pressable disabled={saving} accessibilityRole="button" accessibilityLabel={`Karte ${index + 1}`} onPress={() => { void choose('karte', item); }} style={({ pressed }) => [ds.cardBack, { flex: 1, aspectRatio: .75, opacity: pressed ? .7 : 1 }]}><Image source={photos['logo-seelenplanerin']} style={{ width: '74%', aspectRatio: 1 }} contentFit="contain" /></Pressable>} />
          <Copy style={{ fontSize: 12 }}>Lenormandkarten Seelenplanerin</Copy>
        </>}
        {saving && <ActivityIndicator color={C.bordeaux} />}
        {saveError && <Copy>Das Speichern auf deinem Gerät hat nicht geklappt. Bitte versuche es erneut.</Copy>}
        {step > 0 && <Pressable accessibilityRole="button" onPress={() => setStep(step - 1)}><Text style={ds.link}>Zurück</Text></Pressable>}
        {plan && <Pressable accessibilityRole="button" onPress={() => { setWizard(false); setStep(-1); }}><Text style={ds.link}>Zurück zu meinem Seelenplan</Text></Pressable>}
      </Section>
    </Page>;
  }
  if (!plan || wizard) return <Page><Hero image={photos['start-heute']} title="Dein Seelenplan" eyebrow="Die Seelenplanerin" layout="start" position="center 12%">
    <Copy style={{ fontFamily: 'CormorantGaramond', fontSize: 27, lineHeight: 31, color: C.rosa }}>Was in dir angelegt ist und was dich davon abhält.</Copy>
    <Copy style={{ color: C.hell }}>Fünf Fragen, eine Karte, drei Minuten.</Copy>
    <Button title="Meinen Seelenplan öffnen" light onPress={() => { void begin(); }} />
  </Hero><Section><Copy style={{ fontSize: 13 }}>Deine Antworten und dein Seelenplan bleiben nur auf diesem Gerät. Ohne Anmeldung.</Copy>{plan && <Button title="Zurück zu meinem Seelenplan" onPress={() => setWizard(false)} />}</Section></Page>;

  const result = resultFor(plan.answers); const openDays = unlockedDays(plan); void today;
  return <Page>
    <Hero image={photos['seelenplan-meer']} title="Mein Seelenplan" eyebrow="Nur für dich" />
    <Section tone="bordeaux"><Label style={{ color: C.rosa, textAlign: 'center' }}>Dein Satz</Label><Copy style={{ fontFamily: 'CormorantGaramond', fontSize: 30, lineHeight: 35, color: C.hell, textAlign: 'center' }}>{result.sentence}</Copy></Section>
    <Section><Heading>Deine sieben Tage</Heading>
      <FlatList scrollEnabled={false} data={[1, 2, 3, 4, 5, 6, 7]} keyExtractor={day => String(day)} renderItem={({ item: day }) => {
        const isOpen = day <= openDays; const complete = plan.completed.includes(day); const task = taskForDay(plan.answers, day);
        return <Pressable accessibilityRole="checkbox" accessibilityLabel={`Tag ${day}`} accessibilityState={{ checked: complete, disabled: !isOpen }} disabled={!isOpen} onPress={() => { void toggle(day).catch(() => setSaveError(true)); }} style={({ pressed }) => [ds.line, { flexDirection: 'row', gap: 13, paddingVertical: 14, opacity: !isOpen ? .6 : pressed ? .7 : 1 }]}>
          <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: C.bordeaux, backgroundColor: complete ? C.bordeaux : 'transparent', alignItems: 'center', justifyContent: 'center', marginTop: 3 }}><Text style={{ color: C.hell, fontFamily: 'Jost', fontSize: 14 }}>{complete ? '✓' : ''}</Text></View>
          <View style={{ flex: 1 }}><Heading style={{ fontSize: 24, lineHeight: 29 }}>Tag {day}{day === openDays && openDays < 7 ? ', heute' : ''}</Heading>
            {isOpen ? <>{task && <Copy>{task}</Copy>}<Copy>{EVENING_TASK}</Copy></> : <Copy>Ab {dayDate(plan, day)}</Copy>}
          </View>
        </Pressable>;
      }} />
      <Copy style={{ fontSize: 13 }}>Verpasste Tage bleiben offen. Ohne Druck, in deinem Tempo.</Copy>
      {saveError && <Copy>Der Haken konnte gerade nicht gespeichert werden. Bitte versuche es erneut.</Copy>}
      {!!meditations.length && <><Label>Meditationen</Label><FlatList scrollEnabled={false} data={meditations} keyExtractor={item => String(item.id)} ItemSeparatorComponent={() => <View style={{ height: 12 }} />} renderItem={({ item }) => <Tile image={photos.meditation} title={item.title} subtitle={item.dauer} onPress={() => router.push({ pathname: '/meditation', params: { id: String(item.id) } })} />} /></>}
      <Button title="Mit Lara besprechen" onPress={() => { void openExternal(APPOINTMENT); }} />
      <WebinarCard />
    </Section>
    <Section><Label>Deine Karte</Label><View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}><Image source={cardImages[testCardNumbers[plan.answers.karte]]} style={{ width: 116, aspectRatio: .68, borderRadius: 12 }} contentFit="contain" /><View style={{ flex: 1 }}><Heading>{result.card[0]}</Heading><Copy>{result.card[1]}</Copy></View></View><Copy style={{ fontFamily: 'CormorantGaramond', fontSize: 26, lineHeight: 31 }}>{result.card[2]}</Copy><Copy style={{ fontSize: 12 }}>Lenormandkarten Seelenplanerin</Copy></Section>
    <Section tone="rosa"><Label>Die Seele</Label><Heading>{result.gift[0]}</Heading><Copy>{result.gift[1]}</Copy></Section>
    <Section><Label>Was dich davon abhält</Label><Heading>{result.pattern[0]}</Heading><Copy>{result.place}</Copy><Copy>{result.night}</Copy><Copy>{result.pattern[1]}</Copy></Section>
    <Section tone="puder"><Label>Der Plan</Label><Copy>1. {result.firstTask}</Copy><Copy>2. {result.secondTask}</Copy><Copy>3. Sag dir sieben Abende lang deinen Satz laut.</Copy></Section>
    <OfferSection id={result.offer} />
    <Section><Copy style={{ fontSize: 13 }}>{PLAN_DISCLAIMER}</Copy><Pressable accessibilityRole="button" onPress={() => { setWizard(true); setStep(-1); }}><Text style={ds.link}>Noch einmal von vorn</Text></Pressable></Section>
  </Page>;
}
