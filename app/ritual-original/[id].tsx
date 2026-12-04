import React from 'react';
import { View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Button, C, Copy, Heading, Label, Page, Section } from '@/components/seelen-design';
import { RITUALE_2026 } from '@/data/rituale-kalender';
import { SHOP, openExternal } from '@/lib/seelen-links';
import { CALENDAR_NOTICE_2027, displayOriginalRitualText } from '@/lib/moon-calendar-2027';

export function generateStaticParams() { return RITUALE_2026.map(ritual => ({ id: ritual.id })); }
export default function RitualOriginalScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const ritual = RITUALE_2026.find(r => r.id === id);
  if (!ritual) return <Page back><Section><Copy>Dieses Ritual wurde nicht gefunden.</Copy></Section></Page>;
  return <Page back>
    <Section><Label>{ritual.kategorie}</Label><Heading>{displayOriginalRitualText(ritual.titel)}</Heading><Copy>{displayOriginalRitualText(ritual.kurz)}</Copy>{!!ritual.materialien.length && <><Heading style={{ fontSize: 26 }}>Materialien</Heading>{ritual.materialien.map((item, index) => <Copy key={index}>{displayOriginalRitualText(item)}</Copy>)}</>}</Section>
    {/* Article paragraphs share Page's single scroll owner. A disabled nested
        FlatList blocks touch panning over the text on Android browsers. */}
    <Section tone="rosa"><View>{ritual.abschnitte.map((item, index) => <View key={index} style={{ paddingBottom: 16 }}>{item.typ === 'h2' ? <Heading style={{ fontSize: 26, lineHeight: 32 }}>{displayOriginalRitualText(item.text)}</Heading> : <Copy>{displayOriginalRitualText(item.text)}</Copy>}</View>)}</View></Section>
    {!!ritual.affirmation && <Section tone="wein"><Label style={{ color: C.gold }}>Affirmation</Label><Copy style={{ color: C.hell, fontFamily: 'CormorantGaramond', fontSize: 28, lineHeight: 34 }}>{displayOriginalRitualText(ritual.affirmation)}</Copy></Section>}
    <Section><Label>Hinweis</Label><Copy style={{ fontSize: 14, lineHeight: 22 }}>{CALENDAR_NOTICE_2027}</Copy><Button title="Zum Shop" onPress={() => { void openExternal(SHOP); }} /></Section>
  </Page>;
}
