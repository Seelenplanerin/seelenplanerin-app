import { getBundledMeditation, type PublicMeditation } from './public-meditation-catalog';

/** Metro copies these original m4a assets; no transcoding or audio processing. */
export function getMeditationAudioSource(meditation: PublicMeditation): number | string {
  const original = getBundledMeditation(meditation);
  if (original?.id === 'public-mut-zur-veraenderung') {
    return require('../assets/audio/meditations/Mut-zur-Veraenderung.m4a');
  }
  if (original?.id === 'public-selbstliebe') {
    return require('../assets/audio/meditations/Selbstliebe.m4a');
  }
  return meditation.audioUrl;
}
