import React from 'react';
import { router } from 'expo-router';
import { Button, Hero, Page, Section, Tile } from '@/components/seelen-design';
import { photos } from '@/data/redesign/images';
import { OfferId, planTexts } from '@/lib/seelenplan';
import { offerImages } from '@/components/seelen-offer';
import { APPOINTMENT, SHOP, openExternal } from '@/lib/seelen-links';
import { WebinarCard } from '@/components/webinar-card';
import { RitualSetCatalog } from '@/components/ritual-commerce';
export default function LaraScreen() {
  return <Page><Hero image={photos['mit-lara']} title="Mit Lara" eyebrow="Wir gehen zusammen" position="center 23%" /><Section>
    <WebinarCard />
    {(['klang', 'akademie', 'table'] as OfferId[]).map(id => <Tile key={id} image={offerImages[id]} title={planTexts.T[id][1]} subtitle={planTexts.T[id][0]} onPress={() => router.push({ pathname: '/angebot/[id]', params: { id } })} />)}
    <Tile image={photos.einzelsessions} title="Einzelsessions" subtitle="Aura Reading, ThetaHealing, Seelenlegung" onPress={() => router.push('/einzelsessions')} />
    <Tile image={photos.shop} title="Shop" subtitle="Armbänder, Kerzen, Rituale" onPress={() => { void openExternal(SHOP); }} />
    <RitualSetCatalog />
    <Button title="Termin buchen" onPress={() => { void openExternal(APPOINTMENT); }} />
  </Section></Page>;
}
