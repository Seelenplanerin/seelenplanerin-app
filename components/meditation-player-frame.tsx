import React, { type ReactNode } from 'react';
import { ActivityIndicator } from 'react-native';
import { Button, C, Copy, Heading, Label, Section } from '@/components/seelen-design';
import { type PublicMeditation } from '@/lib/public-meditation-catalog';

export function meditationTime(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

export function MeditationPlayerFrame({ meditation, playing, currentTime, duration, loading = false, error, onToggle, children }: {
  meditation: PublicMeditation;
  playing: boolean;
  currentTime: number;
  duration: number;
  loading?: boolean;
  error?: string;
  onToggle: () => void;
  children?: ReactNode;
}) {
  return <Section tone="rosa">
    <Label>Kostenlos · Ohne Anmeldung</Label>
    <Heading>{meditation.title}</Heading>
    {!!meditation.description && <Copy>{meditation.description}</Copy>}
    <Copy>{meditationTime(currentTime)} / {meditation.dauer || meditationTime(duration)}</Copy>
    {loading && <ActivityIndicator color={C.bordeaux} accessibilityLabel="Audio wird geladen" />}
    <Button title={playing ? 'Pause' : 'Abspielen'} onPress={onToggle} />
    {!!error && <Copy>{error}</Copy>}
    {children}
  </Section>;
}
