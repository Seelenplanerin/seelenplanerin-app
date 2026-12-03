import React from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import { Button, C, Copy, Heading, Label, Page, Section, ds } from '@/components/seelen-design';
import { cardImages, photos } from '@/data/redesign/images';
import { useDailyCard } from '@/lib/daily-card';
export default function DailyCardScreen() {
  const { daily, card, reveal, error, refresh } = useDailyCard();
  return <Page back><Section><Label>Heute für dich</Label><Heading>Deine Karte</Heading><Copy>Lenormandkarten Seelenplanerin</Copy>
    {error ? <><Copy>Deine Karte konnte gerade nicht auf diesem Gerät gespeichert werden.</Copy><Button title="Erneut versuchen" onPress={() => { void refresh(); }} /></> : !daily || !card ? <ActivityIndicator color={C.bordeaux} /> : !daily.revealed ? <>
      <Pressable accessibilityRole="button" accessibilityLabel="Deine Karte aufdecken" onPress={() => { void reveal(); }} style={({ pressed }) => [ds.cardBack, { width: 205, aspectRatio: .68, alignSelf: 'center', marginVertical: 15, opacity: pressed ? .7 : 1 }]}><Image source={photos['logo-seelenplanerin']} style={{ width: 155, height: 160 }} contentFit="contain" /></Pressable><Button title="Meine Karte aufdecken" onPress={() => { void reveal(); }} />
    </> : <><Image source={cardImages[card.nummer]} accessibilityLabel={`Lenormandkarten Seelenplanerin – ${card.nummer} ${card.name}`} style={{ width: 215, aspectRatio: .68, alignSelf: 'center', marginVertical: 10 }} contentFit="contain" /><Heading>{card.nummer} · {card.name}</Heading><Label>Bedeutung</Label><Copy>{card.bedeutung}</Copy><Label>Einladung</Label><Copy>{card.einladung}</Copy><Label>Deine Frage</Label><Copy style={{ fontFamily: 'CormorantGaramond', fontSize: 28, lineHeight: 34 }}>{card.frage}</Copy></>}
  </Section></Page>;
}
