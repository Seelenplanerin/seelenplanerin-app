import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';

import { Button, C, Copy, Heading, Label, ds } from '@/components/seelen-design';
import {
  resolveRitualRecommendations2027,
  ritualSets2027,
  type RitualCommerceSet,
  type RitualRecommendationProps,
} from '@/data/ritual-commerce-2027';
import { openExternal } from '@/lib/seelen-links';

export { ritualSets2027 } from '@/data/ritual-commerce-2027';

// Statische lokale Requires für Metro; die Originalfotos werden weder beschnitten
// noch nachgeladen. Namen/Inhalt/Ziele bleiben ausschließlich im JSON-Katalog.
const setImages: Record<string, number> = {
  'Schutz-Ritual-Set.jpg': require('@/assets/images/sets-2027/Schutz-Ritual-Set.jpg'),
  'Selbstliebe-Set.jpg': require('@/assets/images/sets-2027/Selbstliebe-Set.jpg'),
  'Klarheit & Ruhe Set.jpg': require('@/assets/images/sets-2027/Klarheit & Ruhe Set.jpg'),
  'Manifestations-Set.jpg': require('@/assets/images/sets-2027/Manifestations-Set.jpg'),
  'Komplett-Ritual-Set.jpg': require('@/assets/images/sets-2027/Komplett-Ritual-Set.jpg'),
};

function RitualSetOffer({ set }: { set: RitualCommerceSet }) {
  return (
    <View style={styles.setCard} testID={`ritual-set-${set.name}`}>
      <Image
        source={setImages[set.imageFile]}
        style={styles.setImage}
        contentFit="contain"
        accessible
        accessibilityRole="image"
        accessibilityLabel={set.name}
        accessibilityIgnoresInvertColors
      />
      <View style={styles.setCopy}>
        <Label>Passendes Set</Label>
        <Heading style={styles.setTitle}>{set.name}</Heading>
        <Copy>{set.inhalt}</Copy>
        <View style={styles.button}>
          <Button title="Zum Set" onPress={() => void openExternal(set.link)} />
        </View>
      </View>
    </View>
  );
}

/** Ohne Namen/Bestands-ID (z. B. Viertelimpuls) wird bewusst nichts angehängt. */
export function RitualRecommendations(props: {
  setName?: string;
  accessoryName?: string;
  legacyRitualId?: string;
}) {
  const { set, accessory, missingLegacyAssignment } = resolveRitualRecommendations2027(props satisfies RitualRecommendationProps);
  if (!set && !accessory && !missingLegacyAssignment) return null;

  return (
    <View style={styles.recommendations} testID="ritual-recommendations-2027">
      {set && <RitualSetOffer set={set} />}
      {missingLegacyAssignment && (
        <Copy>Für dieses Jahreskreis-Ritual ist keine belegte Setzuordnung vorhanden.</Copy>
      )}
      {accessory && (
        <View style={styles.accessory} testID="ritual-accessory-2027">
          <Label>Dazu passt</Label>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={accessory.name}
            accessibilityHint="Öffnet das Zusatzprodukt im externen Shop."
            onPress={() => void openExternal(accessory.link)}
            style={({ pressed }) => [styles.accessoryLink, { opacity: pressed ? 0.75 : 1 }]}
          >
            <Text style={styles.accessoryName}>{accessory.name}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

/** Alle fünf gelieferten Sets direkt sichtbar; kein Umweg über alte Shoprouten. */
export function RitualSetCatalog() {
  return (
    <View style={styles.catalog} testID="ritual-set-catalog-2027">
      {ritualSets2027.map(set => (
        <View key={set.name} style={styles.catalogItem}>
          <RitualSetOffer set={set} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  recommendations: { width: '100%', gap: 16 },
  setCard: {
    width: '100%',
    backgroundColor: C.rosa,
    borderWidth: 1,
    borderColor: C.puder,
    borderRadius: 18,
    overflow: 'hidden',
  },
  setImage: { width: '100%', aspectRatio: 1, maxHeight: 340, backgroundColor: C.hell },
  setCopy: { padding: 20, gap: 10 },
  setTitle: { fontSize: 27, lineHeight: 33 },
  button: { paddingTop: 5 },
  accessory: { borderTopWidth: 1, borderTopColor: C.puder, paddingTop: 14, gap: 3 },
  accessoryLink: { minHeight: 48, justifyContent: 'center', alignSelf: 'flex-start', paddingVertical: 10 },
  accessoryName: { ...ds.link, paddingVertical: 0, textAlign: 'left', flexShrink: 1 },
  catalog: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  catalogItem: { flexBasis: 300, flexGrow: 1, minWidth: 0, maxWidth: '100%' },
});
