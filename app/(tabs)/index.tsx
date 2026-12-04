import React, { useEffect, useState } from 'react';
import { AppState, View } from 'react-native';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, Hero, Label, Page, Section, Tile, ds } from '@/components/seelen-design';
import { cardImages, photos } from '@/data/redesign/images';
import { useDailyCard } from '@/lib/daily-card';
import { usePublicMeditations } from '@/lib/public-meditations';
import { getMoonPhaseForDate } from '@/lib/moon-phase';
import { RAUHNAECHTE, openExternal } from '@/lib/seelen-links';
import { getMoonEvent2027ForDate, getUpcomingRitual2027 } from '@/lib/moon-calendar-2027';
import { DailyImpulseCard } from '@/components/daily-impulse';
import { useDailyImpulse } from '@/lib/use-daily-impulse';
export default function HeuteScreen() {
  const { daily } = useDailyCard();
  const { dailyMeditation } = usePublicMeditations();
  const dailyImpulse = useDailyImpulse();
  const { impulse: impulseTap } = useLocalSearchParams<{ impulse?: string }>();
  // Export and first client render must agree, even across a Berlin day/year boundary.
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const refresh = () => setNow(new Date());
    refresh();
    const timer = setInterval(refresh, 60_000);
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') refresh(); });
    return () => { clearInterval(timer); subscription.remove(); };
  }, []);
  const moon = now ? getMoonPhaseForDate(now) : null;
  const moonEvent = now ? getMoonEvent2027ForDate(now) : null;
  const nextRitual = now ? getUpcomingRitual2027(now) : null;
  const cardThumb = daily?.revealed ? <Image source={cardImages[daily.number]} style={ds.thumb} contentFit="contain" /> : <View style={[ds.thumb, ds.cardBack]}><Image source={photos['logo-seelenplanerin']} style={{ width: 52, height: 52 }} contentFit="contain" /></View>;
  return <Page scrollResetKey={impulseTap}><Hero image={photos['start-heute']} title="Dein Seelenplan" eyebrow="Schön, dass du da bist" layout="home" position="center 22%"><View style={{ height: 4 }} /><Button title="Jetzt öffnen" light onPress={() => router.push('/(tabs)/seelenplan')} /></Hero>
    {dailyImpulse && <DailyImpulseCard impulse={dailyImpulse} />}
    <Section><Label>Heute für dich</Label><Tile title="Deine Karte" subtitle="Lenormandkarten Seelenplanerin" thumbnail={cardThumb} onPress={() => router.push('/deine-karte')} />
      <Tile title="Der Mond heute" subtitle={moon ? `${moonEvent?.phase || moon.name} · Mit passendem Ritual` : 'Mit passendem Ritual'} image={cardImages[32]} onPress={() => router.push('/(tabs)/mond')} />
      {!!nextRitual && <View testID="next-ritual-preview" style={{ gap: 10 }}><Label>Das nächste Ritual</Label><Tile title={nextRitual.titel} subtitle={`${new Date(nextRitual.datum + 'T12:00:00Z').toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin', day: 'numeric', month: 'long' })} · ${nextRitual.phase || 'Jahreskreis'}`} image={cardImages[32]} onPress={() => router.push({ pathname: '/ritual-2027/[id]', params: { id: nextRitual.id } })} /></View>}
      {!!now && !!dailyMeditation && <Tile title="Meditation" subtitle={dailyMeditation.title} image={photos.meditation} onPress={() => router.push({ pathname: '/meditation', params: { id: String(dailyMeditation.id) } })} />}
      <Label style={{ marginTop: 5 }}>Aktuell</Label><Tile title="Rauhnächte" subtitle="Kostenlos dabei sein" image={photos.rauhnaechte} onPress={() => { void openExternal(RAUHNAECHTE); }} />
    </Section></Page>;
}
