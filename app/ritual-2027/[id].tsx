import React from 'react';
import { Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, C, Copy, Heading, Label, Page, Section, ds } from '@/components/seelen-design';
import { RitualRecommendations } from '@/components/ritual-commerce';
import {
  CALENDAR_ENTRIES_2027, CALENDAR_NOTICE_2027, displayOriginalRitualText,
  formatCalendarDate, getCalendarEntry2027,
} from '@/lib/moon-calendar-2027';

export function generateStaticParams() {
  return CALENDAR_ENTRIES_2027.map(entry => ({ id: entry.id }));
}
export default function Ritual2027Screen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const entry = getCalendarEntry2027(id);
  if (!entry) return <Page back><Section><Heading>Termin nicht gefunden</Heading><Copy>Für diese Adresse liegt kein Eintrag im Kalender 2027 vor.</Copy><Button title="Zum Ritualkalender" onPress={() => router.push('/(tabs)/rituale')} /></Section></Page>;
  const isYearCircle = entry.kind === 'jahreskreis';
  return <Page back>
    <Section>
      <Label>{isYearCircle ? 'Jahreskreis · 2027' : `${entry.phase} · 2027`}</Label>
      <Copy>{formatCalendarDate(entry.datum)}{!isYearCircle ? ` · ${entry.uhrzeit} Uhr` : ''}</Copy>
      {!isYearCircle && <Copy>{entry.zeichen} · Europe/Berlin</Copy>}
      {entry.kind === 'impuls' ? <><Heading>{entry.phase}</Heading><Label>Dein Impuls</Label><Copy>{entry.impuls}</Copy></> : <Heading>{entry.kind === 'jahreskreis' ? displayOriginalRitualText(entry.titel) : entry.titel}</Heading>}
      {entry.kind === 'mondritual' && <><Label>Worum es geht</Label><Copy>{entry.worum}</Copy></>}
      {entry.kind === 'jahreskreis' && entry.original && <Copy>{displayOriginalRitualText(entry.original.kurz)}</Copy>}
    </Section>
    {entry.kind === 'mondritual' && <>
      <Section tone="rosa"><Heading style={{ fontSize: 27 }}>Für dein Ritual</Heading><Label>Im Set enthalten</Label>{entry.im_set_enthalten.map((item, index) => <Copy key={index}>{item}</Copy>)}{entry.ausserdem.length > 0 && <><Label>Außerdem</Label>{entry.ausserdem.map((item, index) => <Copy key={index}>{item}</Copy>)}</>}</Section>
      <Section><Heading>Deine vier Schritte</Heading>{entry.schritte.map((step, index) => <View key={index} style={{ flexDirection: 'row', gap: 14, paddingVertical: 8 }}><Text style={[ds.heading, { color: C.gold, fontSize: 30, width: 26 }]}>{index + 1}</Text><Copy style={{ flex: 1 }}>{step}</Copy></View>)}</Section>
      <Section tone="wein"><Label style={{ color: C.gold }}>Dein Satz</Label><Copy style={{ color: C.hell, fontFamily: 'CormorantGaramond', fontSize: 30, lineHeight: 37 }}>{entry.dein_satz}</Copy></Section>
    </>}
    {entry.kind === 'jahreskreis' && (entry.original ? <>
      {entry.original.materialien.length > 0 && <Section tone="rosa"><Heading style={{ fontSize: 27 }}>Materialien</Heading>{entry.original.materialien.map((item, index) => <Copy key={index}>{displayOriginalRitualText(item)}</Copy>)}</Section>}
      <Section>{entry.original.abschnitte.map((section, index) => <View key={index} style={{ paddingBottom: 12 }}>{section.typ === 'h2' ? <Heading style={{ fontSize: 27, lineHeight: 33 }}>{displayOriginalRitualText(section.text)}</Heading> : <Copy>{displayOriginalRitualText(section.text)}</Copy>}</View>)}</Section>
      {!!entry.original.affirmation && <Section tone="wein"><Label style={{ color: C.gold }}>Affirmation</Label><Copy style={{ color: C.hell, fontFamily: 'CormorantGaramond', fontSize: 30, lineHeight: 37 }}>{displayOriginalRitualText(entry.original.affirmation)}</Copy></Section>}
    </> : <Section tone="rosa"><Copy>Für {entry.name} ist kein Originalritual hinterlegt. Der Termin stammt aus dem Kalender 2027; es wurde kein Ritualtext ergänzt.</Copy></Section>)}
    <Section><Label>Hinweis</Label><Copy style={{ fontSize: 14, lineHeight: 22 }}>{CALENDAR_NOTICE_2027}</Copy></Section>
    {entry.kind === 'mondritual' && <RitualRecommendations setName={entry.passendes_set.name} accessoryName={entry.dazu_passt.name} />}
    {entry.kind === 'jahreskreis' && entry.original && <RitualRecommendations legacyRitualId={entry.legacyRitualId} />}
    <Section><Button title="Alle Termine 2027" onPress={() => router.push('/(tabs)/rituale')} /></Section>
  </Page>;
}
