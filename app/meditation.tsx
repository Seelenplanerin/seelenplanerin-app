import React, { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { findPublicMeditation, usePublicMeditations } from '@/lib/public-meditations';
import { MeditationPlayer } from '@/components/meditation-player';
import { Button, C, Copy, Heading, Hero, Label, Page, Section } from '@/components/seelen-design';
import { photos } from '@/data/redesign/images';

export default function MeditationScreen() {
  const { id } = useLocalSearchParams<{ id?: string | string[] }>();
  const { items, loading, failed, reload } = usePublicMeditations();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const routeId = Array.isArray(id) ? id[0] : id;
  useEffect(() => { if (routeId) setSelectedId(routeId); }, [routeId]);
  const selected = selectedId ? findPublicMeditation(items, selectedId) : undefined;

  return <Page back>
    <Hero image={photos.meditation} title="Meine Meditationen" eyebrow="Alles, was ich gern höre" />
    <Section><Copy>Diese Meditationen sind kostenlos und ohne Anmeldung für dich da.</Copy></Section>
    {selected && <MeditationPlayer key={selected.id} meditation={selected} />}
    <Section>
      <FlatList scrollEnabled={false} data={items} keyExtractor={item => String(item.id)}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        renderItem={({ item }) => <View style={styles.entry}>
          <Heading>{item.title}</Heading>
          <Label>{item.dauer ? `${item.dauer} Min. · ` : ''}Kostenlos</Label>
          {!!item.description && <Copy>{item.description}</Copy>}
          <Button title={selected?.id === item.id ? 'Ausgewählt' : 'Meditation öffnen'} onPress={() => setSelectedId(String(item.id))} />
        </View>} />
      {loading && <View style={styles.status}><ActivityIndicator color={C.bordeaux} /><Copy>Weitere Meditationen werden geladen …</Copy></View>}
      {failed && <View style={styles.status}>
        <Copy>Weitere Meditationen konnten gerade nicht geladen werden. Die beiden Originalaufnahmen sind weiterhin für dich da.</Copy>
        <Button title="Erneut versuchen" outline onPress={() => { void reload(); }} />
      </View>}
      {!loading && !items.length && <Copy>Hier sind aktuell keine frei zugänglichen Audiodateien hinterlegt.</Copy>}
    </Section>
  </Page>;
}

const styles = StyleSheet.create({
  separator: { height: 24 },
  entry: { gap: 8 },
  status: { gap: 12, marginTop: 20 },
});
