import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { Hero, Page, Section, Copy } from '@/components/seelen-design';
import { OfferSection, offerImages } from '@/components/seelen-offer';
import { OfferId, planTexts } from '@/lib/seelenplan';
export function generateStaticParams() { return ['klang', 'akademie', 'table'].map(id => ({ id })); }
export default function OfferScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  if (!['klang', 'akademie', 'table'].includes(id)) return <Page back><Section><Copy>Dieses Angebot wurde nicht gefunden.</Copy></Section></Page>;
  const key = id as OfferId;
  return <Page back><Hero image={offerImages[key]} title={planTexts.T[key][1]} eyebrow={planTexts.T[key][0]} position="center 15%" /><OfferSection id={key} image={false} showTitle={false} /></Page>;
}
