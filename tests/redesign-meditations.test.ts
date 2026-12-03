import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  BUNDLED_PUBLIC_MEDITATIONS,
  findPublicMeditation,
  getDailyPublicMeditation,
  hasRealAudio,
  mergePublicMeditations,
  millisecondsUntilNextMeditationDay,
  normalizeMeditationTitle,
  type PublicMeditation,
} from '../lib/public-meditation-catalog';
import { toggleWebMeditationPlayback, type MeditationWebAudio } from '../lib/meditation-web-playback';

const publicRow = (data: Partial<PublicMeditation> = {}): PublicMeditation => ({
  id: 31, title: 'Bestehende Atemmeditation', audioUrl: 'https://audio.example.test/atem.m4a', isPremium: 0, isActive: 1, ...data,
});

describe('Gelieferte kostenlose Originalmeditationen', () => {
  it('enthält beide exakten Titel und Dauern, ohne Login oder Backend', () => {
    const items = mergePublicMeditations();
    expect(items.map(item => [item.title, item.dauer, item.isPremium])).toEqual([
      ['Mut zur Veränderung', '8:16', 0], ['Selbstliebe', '9:27', 0],
    ]);
    expect(items.every(hasRealAudio)).toBe(true);
  });

  it.each([
    ['Mut-zur-Veraenderung.m4a', 'a3b3f6b080028f2fab3bca5b5762bf086ea9de40db29ccffaee4194696c63198'],
    ['Selbstliebe.m4a', '542e7481eaba4e93530cc11fa459c28c9bd4503903c84069c65a175eac29fcfe'],
  ])('bewahrt %s bytegenau', (filename, sha) => {
    const bytes = fs.readFileSync(`assets/audio/meditations/${filename}`);
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(sha);
  });

  it('verwendet das unveränderte gelieferte Originalbild', () => {
    const bytes = fs.readFileSync('assets/redesign/Bilder/meditation.jpg');
    expect(createHash('sha256').update(bytes).digest('hex')).toBe('5a979896baf1873c8f6255474bf835ce34f0f3eb71c1eb53d7a34f1552287fd8');
    expect(fs.readFileSync('app/meditation.tsx', 'utf8')).toContain('image={photos.meditation}');
    expect(fs.readFileSync('app/(tabs)/ich.tsx', 'utf8')).toContain("path: '/meditation'");
  });
});

describe('Sichere nichtmutierende öffentliche Zusammenführung', () => {
  it('fasst Schreibweise, Umlaut, Leerzeichen und Dateititel zusammen', () => {
    expect(normalizeMeditationTitle(' Mut-zur-Veraenderung ')).toBe(normalizeMeditationTitle('Mut zur Veränderung'));
    const input = [publicRow({ id: 7, title: '  MUT ZUR VERÄNDERUNG  ' }), publicRow({ id: 8, title: 'Selbstliebe' })];
    const before = structuredClone(input);
    const items = mergePublicMeditations(input);
    expect(items).toHaveLength(2);
    expect(items[0].title).toBe('Mut zur Veränderung');
    expect(items[0].dauer).toBe('8:16');
    expect(findPublicMeditation(items, 7)?.id).toBe(BUNDLED_PUBLIC_MEDITATIONS[0].id);
    expect(findPublicMeditation(items, '8')?.id).toBe(BUNDLED_PUBLIC_MEDITATIONS[1].id);
    expect(input).toEqual(before);
  });

  it('erkennt Datei-ID und beide Originaldateinamen selbst bei anderem Titel', () => {
    const rows = [
      publicRow({ id: 12, title: 'Anderer Anzeigename', fileId: BUNDLED_PUBLIC_MEDITATIONS[0].fileId }),
      publicRow({ id: 13, title: 'Alter Uploadname', audioUrl: 'https://cdn.example.test/other/Selbstliebe.m4a?signature=changed' }),
    ];
    const items = mergePublicMeditations(rows);
    expect(items).toHaveLength(2);
    expect(findPublicMeditation(items, 12)?.title).toBe('Mut zur Veränderung');
    expect(findPublicMeditation(items, 13)?.title).toBe('Selbstliebe');
  });

  it('behält andere öffentliche Bestände und dedupliziert signierte URLs und IDs', () => {
    const items = mergePublicMeditations([
      publicRow({ audioUrl: 'https://audio.example.test/atem.m4a?token=old' }),
      publicRow({ id: 32, title: 'Alter Titel', audioUrl: 'https://audio.example.test/atem.m4a?token=new' }),
      publicRow({ id: 31, title: 'Noch ein Name', audioUrl: 'https://audio.example.test/alt.m4a' }),
      publicRow({ id: 44, title: 'Weiteres Original', audioUrl: 'https://other.example.test/atem.m4a' }),
    ]);
    expect(items).toHaveLength(4);
    expect(findPublicMeditation(items, 32)?.id).toBe(31);
    expect(items.at(-1)?.title).toBe('Weiteres Original');
    expect(mergePublicMeditations(items)).toEqual(items);
  });

  it('vereinigt auch transitive Titel-/Datei-Dubletten', () => {
    const items = mergePublicMeditations([
      publicRow({ id: 50, title: 'A', fileId: 'original-file' }),
      publicRow({ id: 51, title: 'B', audioUrl: 'https://audio.example.test/b.m4a' }),
      publicRow({ id: 52, title: 'B', fileId: 'original-file', audioUrl: 'https://audio.example.test/c.m4a' }),
    ]);
    expect(items).toHaveLength(3);
    expect(findPublicMeditation(items, 51)?.id).toBe(50);
    expect(findPublicMeditation(items, 52)?.id).toBe(50);
  });

  it('macht Premium-/inaktive Bestände niemals öffentlich, auch bei gleichem Titel', () => {
    const member = publicRow({ id: 90, title: 'Selbstliebe', isPremium: 1 });
    const items = mergePublicMeditations([member, publicRow({ id: 91, isActive: 0 }), publicRow({ id: 92, audioUrl: 'http://insecure.test/a.m4a' })]);
    expect(items).toHaveLength(2);
    expect(findPublicMeditation(items, 90)).toBeUndefined();
    expect(member.isPremium).toBe(1);
  });

  it.each(['javascript:alert(1)', 'file:///tmp/a.m4a', 'asset:/meditations/unknown.m4a', 'https://u:p@example.test/a.m4a'])('weist fremde/unsichere Quelle %s zurück', audioUrl => {
    expect(hasRealAudio(publicRow({ audioUrl }))).toBe(false);
  });
});

describe('Kalenderstabile Tagesmeditation', () => {
  const items = mergePublicMeditations();
  it('bleibt den ganzen Tag gleich und wechselt um lokale Mitternacht', () => {
    const morning = getDailyPublicMeditation(items, new Date(2026, 11, 1, 0, 0));
    expect(getDailyPublicMeditation(items, new Date(2026, 11, 1, 23, 59))?.id).toBe(morning?.id);
    const next = getDailyPublicMeditation(items, new Date(2026, 11, 2, 0, 0));
    expect(next?.id).not.toBe(morning?.id);
    expect(getDailyPublicMeditation(items, new Date(2026, 11, 3))?.id).toBe(morning?.id);
  });

  it('wechselt über Monats-, Jahres- und Sommerzeitgrenzen nach Kalender statt 24 Stunden', () => {
    for (const [a, b] of [
      [new Date(2026, 11, 31, 23, 59), new Date(2027, 0, 1, 0, 0)],
      [new Date(2027, 2, 27, 23, 59), new Date(2027, 2, 28, 23, 59)],
      [new Date(2027, 9, 30, 23, 59), new Date(2027, 9, 31, 23, 59)],
    ]) expect(getDailyPublicMeditation(items, a)?.id).not.toBe(getDailyPublicMeditation(items, b)?.id);
    expect(millisecondsUntilNextMeditationDay(new Date(2026, 11, 1, 23, 59, 59, 900))).toBe(125);
  });

  it('bleibt unabhängig von API-Sortierung und nachgeladenen Titeln bei der gelieferten Zweierauswahl', () => {
    const date = new Date(2026, 11, 1);
    const expected = getDailyPublicMeditation(items, date)?.id;
    expect(getDailyPublicMeditation([...items].reverse(), date)?.id).toBe(expected);
    expect(getDailyPublicMeditation(mergePublicMeditations([publicRow()]), date)?.id).toBe(expected);
    expect(getDailyPublicMeditation([], date)).toBeNull();
    expect(getDailyPublicMeditation(items, new Date('invalid'))).toBeNull();
  });
});

describe('Mobile-Web-Play/Pause direkt aus der Nutzeraktion', () => {
  const audio = (overrides: Partial<MeditationWebAudio> = {}): MeditationWebAudio => ({
    paused: true, ended: false, currentTime: 12, play: vi.fn().mockResolvedValue(undefined), pause: vi.fn(), ...overrides,
  });
  it('ruft play synchron ohne vorherige asynchrone Audio-Initialisierung auf', () => {
    const element = audio(); const fail = vi.fn();
    toggleWebMeditationPlayback(element, fail);
    expect(element.play).toHaveBeenCalledOnce();
    expect(element.pause).not.toHaveBeenCalled();
    expect(element.currentTime).toBe(12);
    expect(fail).not.toHaveBeenCalled();
  });
  it('pausiert und setzt beendete Aufnahmen beim nächsten Play auf Anfang', () => {
    const playing = audio({ paused: false });
    toggleWebMeditationPlayback(playing, vi.fn());
    expect(playing.pause).toHaveBeenCalledOnce();
    expect(playing.play).not.toHaveBeenCalled();
    const ended = audio({ ended: true, currentTime: 496 });
    toggleWebMeditationPlayback(ended, vi.fn());
    expect(ended.currentTime).toBe(0);
    expect(ended.play).toHaveBeenCalledOnce();
  });
  it('behandelt abgelehntes Browserplay und synchrone Fehler', async () => {
    const fail = vi.fn();
    toggleWebMeditationPlayback(audio({ play: vi.fn().mockRejectedValue(new Error('NotAllowedError')) }), fail);
    await Promise.resolve();
    expect(fail).toHaveBeenCalledOnce();
    toggleWebMeditationPlayback(audio({ play: () => { throw new Error('NotSupportedError'); } }), fail);
    toggleWebMeditationPlayback(null, fail);
    expect(fail).toHaveBeenCalledTimes(3);
  });
});
