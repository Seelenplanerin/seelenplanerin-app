/** Deutsche Dativform für die Anzeige der Mondposition; Berechnung und Originaltexte bleiben unverändert. */
const zodiacLocations: Readonly<Record<string, string>> = {
  Widder: 'im Widder',
  Stier: 'im Stier',
  Zwillinge: 'in den Zwillingen',
  Krebs: 'im Krebs',
  Löwe: 'im Löwen',
  Jungfrau: 'in der Jungfrau',
  Waage: 'in der Waage',
  Skorpion: 'im Skorpion',
  Schütze: 'im Schützen',
  Steinbock: 'im Steinbock',
  Wassermann: 'im Wassermann',
  Fische: 'in den Fischen',
};
export function moonZodiacLocation(name: string): string {
  return zodiacLocations[name] ?? name;
}
