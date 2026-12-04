import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { DailyImpulse, formatDailyImpulseDate } from '../shared/daily-impulses';
import { openExternal } from '../lib/seelen-links';
import { C } from './seelen-design';

export function DailyImpulseCard({ impulse }: { impulse: DailyImpulse }) {
  return <View testID="daily-impulse" accessibilityLabel={`Impuls für ${formatDailyImpulseDate(impulse.date)}`} style={s.outer}>
    <Text testID="daily-impulse-label" style={s.label}>Dein Impuls für heute</Text>
    <Text testID="daily-impulse-sentence" style={s.sentence}>{impulse.impulse}</Text>
    {impulse.link && <View style={s.invitation}>
      <Pressable testID="daily-impulse-booking" accessibilityRole="button" accessibilityLabel="Klarheitsgespräch buchen" onPress={() => { void openExternal(impulse.link!); }} style={({ pressed }) => [s.button, { opacity: pressed ? .8 : 1 }]}>
        <Text style={s.buttonText}>Klarheitsgespräch buchen</Text>
      </Pressable>
      <Text style={s.caption}>30 Minuten, kostenlos, persönlich mit mir</Text>
    </View>}
  </View>;
}

const s = StyleSheet.create({
  outer: { paddingHorizontal: 24, paddingTop: 24, paddingBottom: 10, alignItems: 'center', gap: 8 },
  label: { fontFamily: 'Jost', fontSize: 11, lineHeight: 17, letterSpacing: 1.2, color: C.bordeaux, textAlign: 'center' },
  sentence: { fontFamily: 'CormorantGaramond', fontSize: 25, lineHeight: 33, color: C.bordeaux, textAlign: 'center', width: '100%', maxWidth: 580, flexShrink: 1 },
  invitation: { width: '100%', maxWidth: 340, alignItems: 'center', gap: 7 },
  button: { minHeight: 44, borderRadius: 24, paddingVertical: 10, paddingHorizontal: 12, backgroundColor: C.bordeaux, width: '100%', alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: C.hell, fontFamily: 'Jost', fontSize: 14, lineHeight: 20, textAlign: 'center' },
  caption: { fontFamily: 'Jost-Light', color: C.bordeaux, fontSize: 11, lineHeight: 16, textAlign: 'center' },
});
