import React from 'react';
import { Pressable, Text } from 'react-native';
import { router } from 'expo-router';
import { Hero, Page, Section, ds } from '@/components/seelen-design';
import { photos } from '@/data/redesign/images';
const entries = [
  { title: 'Mein Journal', subtitle: 'Meine Gedanken und Träume', path: '/(tabs)/journal' },
  { title: 'Meine Meditationen', subtitle: 'Alles, was ich gern höre', path: '/meditation' },
  { title: 'Seelenjournal', subtitle: 'Für Kundinnen, mit Anmeldung', path: '/seelenjournal' },
  { title: 'Inner Circle', subtitle: 'Für Mitglieder, mit Anmeldung', path: '/community-premium' },
  { title: 'Erinnerungen', subtitle: 'Seelenplan, Mond, Aktuelles', path: '/benachrichtigungen' },
  { title: 'Impressum und Datenschutz', subtitle: '', path: '/impressum' },
];
export default function IchScreen() {
  return <Page><Hero image={photos.ich} title="Ich" eyebrow="Nur du" position="center 7%" /><Section>{entries.map(item => <Pressable key={item.path} accessibilityRole="button" onPress={() => router.push(item.path as any)} style={({ pressed }) => [ds.line, { paddingVertical: 10, opacity: pressed ? .65 : 1 }]}><Text style={ds.tileTitle}>{item.title}</Text>{!!item.subtitle && <Text style={ds.tileSubtitle}>{item.subtitle}</Text>}</Pressable>)}</Section>
    <Pressable accessibilityRole="button" accessibilityLabel="Verwaltung öffnen" onLongPress={() => router.push('/admin')} delayLongPress={1200} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}><Text style={[ds.small, { opacity: .5 }]}>Die Seelenplanerin</Text></Pressable>
  </Page>;
}
