import React from 'react';
import { Pressable, Text } from 'react-native';
import { Image } from 'expo-image';
import { Button, C, Copy, Heading, Label, Section, ds } from '@/components/seelen-design';
import { photos } from '@/data/redesign/images';
import { OfferId, planTexts } from '@/lib/seelenplan';
import { APPOINTMENT, openExternal, whatsappFor } from '@/lib/seelen-links';
export const offerImages = { klang: photos.seelenklang, akademie: photos.seelenakademie, table: photos['ceo-table'] };
export function OfferActions({ id }: { id: OfferId }) {
  const name = id === 'akademie' ? 'die Seelenakademie' : id === 'table' ? 'den CEO-Table' : 'Seelenklang';
  return <>
    <Button title="Mit Lara besprechen" light onPress={() => { void openExternal(APPOINTMENT); }} />
    <Copy style={{ color: C.hell, fontSize: 13, textAlign: 'center' }}>Kostenlos und ganz in Ruhe.</Copy>
    <Button title="Infos per WhatsApp anfordern" outline onPress={() => { void openExternal(whatsappFor(id)); }} />
    <Pressable accessibilityRole="link" onPress={() => { void openExternal(planTexts.L[id]); }}><Text style={[ds.link, { color: C.rosa }]}>Alles über {name} lesen</Text></Pressable>
  </>;
}
export function OfferSection({ id, image = true, showTitle = true }: { id: OfferId; image?: boolean; showTitle?: boolean }) {
  const text = planTexts.T[id];
  return <>
    {image && <Image source={offerImages[id]} style={{ width: '100%', aspectRatio: 1.25 }} contentFit="cover" contentPosition={{ top: '20%', left: '50%' }} />}
    <Section tone="wein">{showTitle && <><Label style={{ color: C.gold }}>{text[0]}</Label><Heading style={{ color: C.hell, fontSize: 40, lineHeight: 46 }}>{text[1]}</Heading></>}<Copy style={{ color: C.hell }}>{text[2]}</Copy><OfferActions id={id} /></Section>
  </>;
}
