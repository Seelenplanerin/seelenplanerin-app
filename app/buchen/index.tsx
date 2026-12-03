import React from 'react';
import { Page, Section, Heading, Button } from '@/components/seelen-design';
import { APPOINTMENT, openExternal } from '@/lib/seelen-links';
export default function BookingScreen() {
  return <Page back><Section><Heading>Termin buchen</Heading><Button title="Termin buchen" onPress={() => { void openExternal(APPOINTMENT); }} /></Section></Page>;
}
