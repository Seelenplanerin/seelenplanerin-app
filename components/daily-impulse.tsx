import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { DailyImpulse, formatDailyImpulseDate, getDailyImpulseLabel } from '../shared/daily-impulses';
import { openExternal } from '../lib/seelen-links';
import { C } from './seelen-design';

function Ornament() {
  return <View accessible={false} style={s.ornament}><View style={s.line} /><Text style={s.star}>✦</Text><View style={s.line} /></View>;
}

export function DailyImpulseCard({ impulse }: { impulse: DailyImpulse }) {
  return <View testID="daily-impulse" accessibilityLabel={`Impuls für ${formatDailyImpulseDate(impulse.date)}`} style={s.outer}>
    <View style={s.card}>
      <Svg pointerEvents="none" accessible={false} width="100%" height="100%" style={StyleSheet.absoluteFill}>
        <Defs><RadialGradient id="daily-impulse-background" cx="50%" cy="50%" rx="70%" ry="70%" fx="50%" fy="50%"><Stop offset="0%" stopColor={C.hell} /><Stop offset="100%" stopColor={C.rosa} /></RadialGradient></Defs>
        <Rect width="100%" height="100%" fill="url(#daily-impulse-background)" />
      </Svg>
      <View style={s.content}>
        <Text testID="daily-impulse-date" style={s.date}>{formatDailyImpulseDate(impulse.date)}</Text>
        <Text style={s.script}>{getDailyImpulseLabel(impulse.type)}</Text>
        <Ornament />
        <Text testID="daily-impulse-sentence" style={s.sentence}>{impulse.impulse}</Text>
        <Ornament />
        {impulse.link ? <View style={s.invitation}>
          <Pressable testID="daily-impulse-booking" accessibilityRole="button" accessibilityLabel="Klarheitsgespräch buchen" onPress={() => { void openExternal(impulse.link!); }} style={({ pressed }) => [s.button, { opacity: pressed ? .8 : 1 }]}>
            <Text style={s.buttonText}>Klarheitsgespräch buchen</Text>
          </Pressable>
          <Text style={s.caption}>30 Minuten, kostenlos, persönlich mit mir</Text>
        </View> : <Text testID="daily-impulse-signature" style={s.signature}>Lara <Text style={s.heart}>♡</Text></Text>}
      </View>
    </View>
  </View>;
}

const s = StyleSheet.create({
  outer: { paddingHorizontal: 22, paddingTop: 24, paddingBottom: 6 },
  card: { borderColor: C.gold, borderWidth: 1, borderRadius: 24, overflow: 'hidden', backgroundColor: C.rosa },
  content: { paddingHorizontal: 24, paddingTop: 25, paddingBottom: 24, minHeight: 370, alignItems: 'center', justifyContent: 'center', gap: 17 },
  date: { fontFamily: 'Jost', color: C.bordeaux, fontSize: 10, lineHeight: 17, letterSpacing: 1.8, textAlign: 'center' },
  script: { fontFamily: 'DancingScript', color: C.gold, fontSize: 30, lineHeight: 40, textAlign: 'center' },
  ornament: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  line: { width: 36, height: 1, backgroundColor: C.gold },
  star: { color: C.gold, fontSize: 11, lineHeight: 17 },
  sentence: { fontFamily: 'CormorantGaramond', fontSize: 29, lineHeight: 35, color: C.bordeaux, textAlign: 'center', width: '100%', flexShrink: 1 },
  signature: { fontFamily: 'DancingScript', color: C.bordeaux, fontSize: 28, lineHeight: 39, textAlign: 'center' },
  heart: { color: C.gold },
  invitation: { width: '100%', alignItems: 'center', gap: 10 },
  button: { minHeight: 50, borderRadius: 28, paddingVertical: 14, paddingHorizontal: 15, backgroundColor: C.bordeaux, width: '100%', alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: C.hell, fontFamily: 'Jost', fontSize: 15, lineHeight: 21, textAlign: 'center' },
  caption: { fontFamily: 'Jost-Light', color: C.bordeaux, fontSize: 11, lineHeight: 17, textAlign: 'center' },
});
