import React, { createElement, useCallback, useRef, useState } from 'react';
import { Asset } from 'expo-asset';
import { useFocusEffect } from 'expo-router';
import { getMeditationAudioSource } from '@/lib/meditation-audio-assets';
import { type PublicMeditation } from '@/lib/public-meditation-catalog';
import { toggleWebMeditationPlayback } from '@/lib/meditation-web-playback';
import { MeditationPlayerFrame } from './meditation-player-frame';

const PLAYBACK_ERROR = 'Die Audiodatei konnte nicht abgespielt werden. Bitte versuche es erneut.';
const audioStyle = { display: 'none' };

/** A real HTMLAudioElement keeps mobile browser user activation and promise errors. */
export function MeditationPlayer({ meditation }: { meditation: PublicMeditation }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const source = Asset.fromModule(getMeditationAudioSource(meditation)).uri;
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(meditation.durationSeconds || 0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const fail = () => { setError(PLAYBACK_ERROR); setPlaying(false); setLoading(false); };

  useFocusEffect(useCallback(() => {
    const audio = audioRef.current;
    return () => { audio?.pause(); };
  }, []));

  const toggle = () => {
    setError('');
    // No await, fetch, timer, or audio-mode call before play(): iOS requires the tap.
    toggleWebMeditationPlayback(audioRef.current, fail);
  };

  return <MeditationPlayerFrame meditation={meditation} playing={playing} currentTime={currentTime}
    duration={duration} loading={loading} error={error} onToggle={toggle}>
    {createElement('audio', {
      ref: audioRef,
      src: source,
      preload: 'metadata',
      playsInline: true,
      style: audioStyle,
      onLoadedMetadata: () => {
        const value = audioRef.current?.duration;
        if (value && Number.isFinite(value)) setDuration(value);
        setLoading(false);
      },
      onTimeUpdate: () => setCurrentTime(audioRef.current?.currentTime || 0),
      onPlaying: () => { setPlaying(true); setLoading(false); },
      onPause: () => { setPlaying(false); setLoading(false); },
      onEnded: () => { setPlaying(false); setLoading(false); },
      onWaiting: () => setLoading(true),
      onCanPlay: () => setLoading(false),
      onError: fail,
    })}
  </MeditationPlayerFrame>;
}
