/** Minimal HTMLAudioElement contract, also testable without browser/media mocks. */
export type MeditationWebAudio = {
  paused: boolean;
  ended: boolean;
  currentTime: number;
  play: () => Promise<void>;
  pause: () => void;
};

/** play() must run synchronously inside the click, especially on mobile Safari. */
export function toggleWebMeditationPlayback(audio: MeditationWebAudio | null, onError: () => void): void {
  if (!audio) { onError(); return; }
  try {
    if (!audio.paused && !audio.ended) {
      audio.pause();
      return;
    }
    if (audio.ended) audio.currentTime = 0;
    const result = audio.play();
    // Unlike expo-audio 1.1's web wrapper, do not discard rejection of play().
    void result?.catch(onError);
  } catch { onError(); }
}
