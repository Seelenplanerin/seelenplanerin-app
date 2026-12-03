import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { getMeditationAudioSource } from '@/lib/meditation-audio-assets';
import { type PublicMeditation } from '@/lib/public-meditation-catalog';
import { MeditationPlayerFrame } from './meditation-player-frame';

const PLAYBACK_ERROR = 'Die Audiodatei konnte nicht abgespielt werden. Bitte versuche es erneut.';

export function MeditationPlayer({ meditation }: { meditation: PublicMeditation }) {
  // useAudioPlayer owns/release-cleans the native player. Do not double-release it.
  const player = useAudioPlayer(getMeditationAudioSource(meditation));
  const status = useAudioPlayerStatus(player);
  const [error, setError] = useState('');
  const [playing, setPlaying] = useState(false);
  const playingRef = useRef(false);
  useEffect(() => {
    // SDK 54 uses playsInSilentMode (not the old expo-av playsInSilentModeIOS).
    void setAudioModeAsync({ playsInSilentMode: true }).catch(() => setError(PLAYBACK_ERROR));
  }, []);
  useEffect(() => {
    playingRef.current = status.playing;
    setPlaying(status.playing);
    if (status.playbackState === 'error') setError(PLAYBACK_ERROR);
  }, [status.playing, status.didJustFinish, status.playbackState]);
  useFocusEffect(useCallback(() => () => {
    try { player.pause(); } catch { /* The hook may already have released the player. */ }
    playingRef.current = false;
  }, [player]));

  const toggle = () => {
    setError('');
    try {
      if (playingRef.current) {
        player.pause();
        playingRef.current = false;
        setPlaying(false);
      } else {
        const play = () => {
          try { player.play(); playingRef.current = true; setPlaying(true); }
          catch { setError(PLAYBACK_ERROR); }
        };
        if (status.didJustFinish || (status.duration > 0 && status.currentTime >= status.duration)) {
          void player.seekTo(0).then(play).catch(() => setError(PLAYBACK_ERROR));
        } else play();
      }
    } catch { setError(PLAYBACK_ERROR); }
  };

  return <MeditationPlayerFrame meditation={meditation} playing={playing} currentTime={status.currentTime}
    duration={status.duration} loading={!status.isLoaded || status.isBuffering} error={error} onToggle={toggle} />;
}
