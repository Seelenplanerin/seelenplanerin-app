import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, C, Copy, Heading } from './seelen-design';
import { WEBINAR, openExternal } from '@/lib/seelen-links';

export function WebinarCard() {
  return <View testID="webinar-inbound" style={s.card}>
    <Heading>Der Inbound-Effekt</Heading>
    <Copy>Kostenloses Webinar mit Meditation, 43 Minuten</Copy>
    <Button title="Platz sichern" onPress={() => { void openExternal(WEBINAR); }} />
  </View>;
}
const s = StyleSheet.create({ card: { backgroundColor: C.rosa, borderColor: C.puder, borderWidth: 1, borderRadius: 20, padding: 20, gap: 13 } });
