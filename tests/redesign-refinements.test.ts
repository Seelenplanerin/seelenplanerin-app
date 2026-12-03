import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { moonZodiacLocation } from '../lib/moon-language';
const read = (path: string) => readFileSync(path, 'utf8');
describe('Vorschaukorrekturen auf Laras Wunsch', () => {
  it.each([
    ['Widder', 'im Widder'], ['Stier', 'im Stier'], ['Zwillinge', 'in den Zwillingen'],
    ['Krebs', 'im Krebs'], ['Löwe', 'im Löwen'], ['Jungfrau', 'in der Jungfrau'],
    ['Waage', 'in der Waage'], ['Skorpion', 'im Skorpion'], ['Schütze', 'im Schützen'],
    ['Steinbock', 'im Steinbock'], ['Wassermann', 'im Wassermann'], ['Fische', 'in den Fischen'],
  ])('formuliert die Mondposition für %s richtig', (name, expected) => {
    expect(moonZodiacLocation(name)).toBe(expected);
  });
  it('verwendet die Sprachformen und den kurzen Ritualbutton', () => {
    const source = read('app/(tabs)/mond.tsx');
    expect(source).toContain('event?.zeichen ?? moonZodiacLocation(getMoonZodiac(date).name)');
    expect(source).toContain('title="Alle Rituale"');
    expect(source).not.toContain('Vorhandene Rituale öffnen');
  });
  it('zeigt die Sieben-Tage-Überschrift einmal und zentriert die Satzüberschrift', () => {
    const source = read('app/(tabs)/seelenplan.tsx');
    expect(source.match(/<Heading>Deine sieben Tage<\/Heading>/g)).toHaveLength(1);
    expect(source).not.toContain('Meine sieben Tage');
    expect(source).toContain("textAlign: 'center' }}>Dein Satz");
    expect(source).toContain("image={photos['start-heute']}");
    expect(source).toContain('layout="start"');
  });
  it('unterdrückt die zweite Titelzeile auf Angebotsseiten, behält aber den Plan-Titel', () => {
    expect(read('app/angebot/[id].tsx')).toContain('showTitle={false}');
    expect(read('components/seelen-offer.tsx')).toContain('showTitle = true');
  });
  it('enthält nur den gewünschten Mitgliederhinweis und bleibt servergeprüft', () => {
    const source = read('app/community-premium.tsx');
    expect(source).toContain('Dieser Bereich ist für Mitglieder.');
    expect(source).toContain('title="Anmelden"');
    expect(source).not.toContain('Bitte melde dich mit deinem aktiven Community-Zugang an.');
    expect(source).toContain('getCommunityMe()');
    expect(source).toContain('if (!focused || !authorized)');
  });
});
