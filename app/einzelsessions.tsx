import React from 'react';
import { Button, Hero, Page, Section } from '@/components/seelen-design';
import { photos } from '@/data/redesign/images';
import { APPOINTMENT, openExternal, SESSIONS } from '@/lib/seelen-links';
export default function SessionsScreen() {
  return <Page back><Hero image={photos.einzelsessions} title="Einzelsessions" eyebrow="Mit Lara" />
    <Section>{SESSIONS.map(session => <Button key={session.url} title={session.title} onPress={() => { void openExternal(session.url); }} />)}<Button title="Termin buchen" onPress={() => { void openExternal(APPOINTMENT); }} /></Section>
  </Page>;
}
