import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Button, C, Copy, Heading, Label, Page, Section, Tile, ds } from '@/components/seelen-design';
import { cardImages } from '@/data/redesign/images';
import { getMoonPhaseForDate, getMoonIllumination, getMoonZodiac, getMoonDirection, getNextExaktePhasen, isMoonWaxing, MOON_PHASES } from '@/lib/moon-phase';
import { getRitualForMoon } from '@/lib/moon-ritual';
import { moonZodiacLocation } from '@/lib/moon-language';
import {
  MOON_EVENTS_2027, type MoonEvent2027, addCalendarDays, berlinDateKey, berlinDateTime,
  calendarEntryTitle, formatCalendarDate, getMoonEvent2027,
} from '@/lib/moon-calendar-2027';

const MONTHS = Array.from({ length: 12 }, (_, index) => ({
  key: `2027-${String(index + 1).padStart(2, '0')}`,
  label: new Intl.DateTimeFormat('de-DE', { month: 'long', timeZone: 'Europe/Berlin' }).format(new Date(Date.UTC(2027, index, 15))),
}));
export default function MondScreen() {
  // A static export's build date must never become the user's current moon date.
  const [ready, setReady] = useState(false);
  useEffect(() => { setReady(true); }, []);
  return ready ? <MondContent /> : <Page back>{null}</Page>;
}
function MondContent() {
  const today = berlinDateKey(new Date());
  const [key, setKey] = useState(today);
  const [month, setMonth] = useState(today.startsWith('2027-') ? today.slice(0, 7) : '2027-01');
  const [showGuide, setShowGuide] = useState(false);
  const date = useMemo(() => berlinDateTime(key), [key]);
  const is2027 = key.startsWith('2027-');
  const event = getMoonEvent2027(key);
  // For 2027 only file events may label a day as a main phase. Geometry still supplies illumination.
  const phase = useMemo(() => is2027
    ? MOON_PHASES.find(item => item.name === (event?.phase ?? (isMoonWaxing(date) ? 'Zunehmender Mond' : 'Abnehmender Mond')))!
    : getMoonPhaseForDate(date), [is2027, event, date]);
  const zodiac = useMemo(() => event?.zeichen ?? moonZodiacLocation(getMoonZodiac(date).name), [event, date]);
  const instant = key === today ? new Date() : date;
  const illumination = getMoonIllumination(instant);
  const upcoming = useMemo(() => is2027 ? [] : getNextExaktePhasen(date, 8).filter(item => !berlinDateKey(item.datum).startsWith('2027-')), [date, is2027]);
  const legacyRitual = useMemo(() => is2027 ? null : getRitualForMoon(date), [date, is2027]);
  const calendar = useMemo(() => MOON_EVENTS_2027.filter(item => month === 'all' || item.datum.startsWith(month)), [month]);
  const move = (days: number) => setKey(addCalendarDays(key, days));
  const open = (item: MoonEvent2027) => router.push({ pathname: '/ritual-2027/[id]', params: { id: item.id } });
  return <Page back><Section><Label>Dein Mondbegleiter</Label>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Vorheriger Tag" onPress={() => move(-1)} style={{ padding: 12 }}><Text style={[ds.text, { fontSize: 28 }]}>‹</Text></Pressable>
      <Copy style={{ flex: 1, textAlign: 'center' }}>{formatCalendarDate(key)}</Copy>
      <Pressable accessibilityRole="button" accessibilityLabel="Nächster Tag" onPress={() => move(1)} style={{ padding: 12 }}><Text style={[ds.text, { fontSize: 28 }]}>›</Text></Pressable>
    </View><Button title="Heute" onPress={() => setKey(today)} />
  </Section>
  <Section tone="rosa"><View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}><Image source={cardImages[32]} style={{ width: 95, aspectRatio: .68 }} contentFit="contain" /><View style={{ flex: 1 }}><Heading>{phase.name}</Heading><Copy>{zodiac}</Copy><Copy>{illumination}% beleuchtet</Copy><Copy>{getMoonDirection(instant)}</Copy></View></View>
    {event ? <><Label>{event.kind === 'impuls' ? 'Dein Impuls' : 'Dein Ritual'}</Label><Copy>{event.kind === 'impuls' ? event.impuls : event.worum}</Copy><Copy>{event.uhrzeit} Uhr · Europe/Berlin</Copy><Button title={event.kind === 'impuls' ? 'Impuls ansehen' : event.titel} onPress={() => open(event)} /></> : <><Copy>{phase.description}</Copy><Label>Energie</Label><Copy>{phase.energy}</Copy>{!is2027 && <><Label>Ritual-Empfehlung</Label><Copy>{phase.ritual}</Copy></>}</>}
  </Section>
  <Section>{legacyRitual && <Tile title={legacyRitual.titel} subtitle={legacyRitual.kurz} onPress={() => router.push({ pathname: '/ritual-original/[id]', params: { id: legacyRitual.id } })} />}<Button title="Alle Rituale" onPress={() => router.push('/(tabs)/rituale')} /></Section>
  <Section tone="rosa"><Label>Mondkalender 2027</Label><Heading>Im Rhythmus des Mondes</Heading><Copy>49 Originaltermine · Uhrzeiten in Europe/Berlin</Copy>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>{[{ key: 'all', label: 'Alle 49' }, ...MONTHS].map(item => <Pressable key={item.key} accessibilityRole="button" accessibilityState={{ selected: month === item.key }} onPress={() => setMonth(item.key)} style={{ paddingVertical: 11, paddingHorizontal: 16, backgroundColor: month === item.key ? C.bordeaux : C.hell, borderRadius: 99 }}><Text style={[ds.small, { color: month === item.key ? C.hell : C.wein }]}>{item.label}</Text></Pressable>)}</ScrollView>
    {calendar.map(item => <Pressable key={item.id} accessibilityRole="button" onPress={() => open(item)} style={[ds.line, { paddingVertical: 14, gap: 5 }]}><Label>{item.phase} · {item.kind === 'impuls' ? 'Impuls' : 'Ritual'}</Label><Heading style={{ fontSize: 26, lineHeight: 32 }}>{calendarEntryTitle(item)}</Heading><Copy>{formatCalendarDate(item.datum)} · {item.uhrzeit} Uhr</Copy><Copy>{item.zeichen}</Copy>{item.kind === 'impuls' && <Copy>{item.impuls}</Copy>}</Pressable>)}
  </Section>
  {!is2027 && <Section><Label>Mondphasen außerhalb 2027</Label><Copy>Astronomische Berechnung · Europe/Berlin. Die Termine für 2027 findest du im Originalkalender oben.</Copy>{upcoming.map(item => <Pressable key={item.datum.toISOString()} accessibilityRole="button" onPress={() => setKey(berlinDateKey(item.datum))} style={[ds.line, { paddingVertical: 12 }]}><Heading style={{ fontSize: 25, lineHeight: 30 }}>{item.name}</Heading><Copy>{formatCalendarDate(berlinDateKey(item.datum))} · {item.datum.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' })} Uhr</Copy></Pressable>)}</Section>}
  <Section><Button title={showGuide ? 'Mondphasen-Guide schließen' : 'Mondphasen-Guide öffnen'} onPress={() => setShowGuide(!showGuide)} />{showGuide && MOON_PHASES.map(item => <View key={item.name} style={{ paddingVertical: 13, gap: 6 }}><Heading>{item.name}</Heading><Copy>{item.description}</Copy><Copy>{item.energy}</Copy><Copy>{item.ritual}</Copy></View>)}</Section>
  </Page>;
}
