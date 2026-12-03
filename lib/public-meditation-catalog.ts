export type PublicMeditation = {
  id: number | string;
  title: string;
  description?: string | null;
  audioUrl: string;
  dauer?: string;
  durationSeconds?: number;
  isPremium: number;
  isActive?: number;
  /** Content identity of a delivered original, not a database record. */
  fileId?: string;
  /** Preserve existing deep links when a remote duplicate uses a different ID. */
  aliases?: readonly (number | string)[];
};

/** Delivered originals. No database seed, upload, auth, or remote URL is needed. */
export const BUNDLED_PUBLIC_MEDITATIONS: readonly PublicMeditation[] = [
  {
    id: 'public-mut-zur-veraenderung',
    title: 'Mut zur Veränderung',
    audioUrl: 'asset:/meditations/Mut-zur-Veraenderung.m4a',
    dauer: '8:16',
    durationSeconds: 496,
    fileId: 'sha256:a3b3f6b080028f2fab3bca5b5762bf086ea9de40db29ccffaee4194696c63198',
    isPremium: 0,
    isActive: 1,
  },
  {
    id: 'public-selbstliebe',
    title: 'Selbstliebe',
    audioUrl: 'asset:/meditations/Selbstliebe.m4a',
    dauer: '9:27',
    durationSeconds: 567,
    fileId: 'sha256:542e7481eaba4e93530cc11fa459c28c9bd4503903c84069c65a175eac29fcfe',
    isPremium: 0,
    isActive: 1,
  },
];

export function normalizeMeditationTitle(value: string): string {
  return value.trim().toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '');
}

/** Only these exact delivered local sources are trusted; arbitrary local URIs are not. */
export function getBundledMeditation(value: Pick<PublicMeditation, 'audioUrl'>): PublicMeditation | undefined {
  return BUNDLED_PUBLIC_MEDITATIONS.find(item => item.audioUrl === value.audioUrl);
}

export function hasRealAudio(value: unknown): value is PublicMeditation {
  if (!value || typeof value !== 'object') return false;
  const m = value as PublicMeditation;
  if ((typeof m.id !== 'string' && typeof m.id !== 'number') || typeof m.title !== 'string' ||
    !m.title.trim() || typeof m.audioUrl !== 'string' || m.isPremium !== 0 || m.isActive === 0) return false;
  const bundled = getBundledMeditation(m);
  if (bundled) return m.id === bundled.id && m.title === bundled.title && m.fileId === bundled.fileId;
  try {
    const url = new URL(m.audioUrl);
    return url.protocol === 'https:' && !!url.hostname && !url.username && !url.password;
  } catch { return false; }
}

function identityKeys(item: PublicMeditation): string[] {
  const keys = [`id:${String(item.id)}`, `title:${normalizeMeditationTitle(item.title)}`];
  if (typeof item.fileId === 'string' && item.fileId.trim()) keys.push(`file:${item.fileId.trim().toLowerCase()}`);
  try {
    const url = new URL(item.audioUrl);
    // A signed URL changing its query still identifies the same source.
    keys.push(`url:${url.origin}${url.pathname}`);
    const filename = decodeURIComponent(url.pathname.split('/').pop() || '');
    // Only the two explicitly delivered filenames are aliases. Do not merge unrelated
    // hosted tracks merely because their providers happen to call them audio.mp3.
    for (const bundled of BUNDLED_PUBLIC_MEDITATIONS) {
      const originalFilename = bundled.audioUrl.split('/').pop()!;
      if (filename.toLowerCase() === originalFilename.toLowerCase()) keys.push(`file:${bundled.fileId}`);
    }
  } catch { /* Invalid inputs have already been filtered out. */ }
  return keys;
}

/**
 * View-only merge. Verified originals win title/source/duration, API IDs remain aliases.
 * Premium/inactive/unsafe rows are filtered BEFORE merging and never become public.
 * Neither input objects nor member inventories nor the database are changed.
 */
export function mergePublicMeditations(existing: readonly unknown[] = []): PublicMeditation[] {
  const groups: { item: PublicMeditation; keys: Set<string>; aliases: Set<number | string> }[] = [];
  for (const item of [...BUNDLED_PUBLIC_MEDITATIONS, ...existing.filter(hasRealAudio)]) {
    const keys = identityKeys(item);
    let matches = groups.filter(group => keys.some(key => group.keys.has(key)));
    const verified = matches.filter(group => !!getBundledMeditation(group.item));
    if (verified.length > 1) {
      // A stale/corrupt API row can reuse another track's URL. It must never
      // collapse two independently verified delivered originals into one.
      const preferred = verified.find(group => normalizeMeditationTitle(group.item.title) === normalizeMeditationTitle(item.title))
        || verified.find(group => group.item.fileId === item.fileId)
        || verified[0];
      matches = matches.filter(group => !getBundledMeditation(group.item) || group === preferred);
    }
    const aliases = [item.id, ...(Array.isArray(item.aliases) ? item.aliases : [])];
    if (!matches.length) {
      groups.push({ item: { ...item }, keys: new Set(keys), aliases: new Set(aliases) });
      continue;
    }
    const target = matches[0];
    keys.forEach(key => target.keys.add(key));
    aliases.forEach(alias => target.aliases.add(alias));
    // Join transitive duplicates as well (one row may share a title with one group
    // and a file ID with another), while retaining the first canonical record.
    for (const other of matches.slice(1)) {
      other.keys.forEach(key => target.keys.add(key));
      other.aliases.forEach(alias => target.aliases.add(alias));
      groups.splice(groups.indexOf(other), 1);
    }
  }
  return groups.map(({ item, aliases }) => ({ ...item, aliases: [...aliases].filter(id => String(id) !== String(item.id)) }));
}

export function findPublicMeditation(items: readonly PublicMeditation[], id: string | number): PublicMeditation | undefined {
  return items.find(item => String(item.id) === String(id) || item.aliases?.some(alias => String(alias) === String(id)));
}

/** Calendar-based rotation of the delivered pair; remote loading cannot change today's pick. */
export function getDailyPublicMeditation(items: readonly PublicMeditation[], date = new Date()): PublicMeditation | null {
  if (!Number.isFinite(date.getTime())) return null;
  const safeItems = items.filter(hasRealAudio);
  const originals = BUNDLED_PUBLIC_MEDITATIONS.flatMap(original => {
    const item = safeItems.find(candidate => candidate.audioUrl === original.audioUrl);
    return item ? [item] : [];
  });
  const choices = originals.length ? originals : [...safeItems].sort((a, b) => String(a.id).localeCompare(String(b.id)));
  if (!choices.length) return null;
  // UTC is used only to count LOCAL calendar components, avoiding DST-length days.
  const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);
  return choices[((day % choices.length) + choices.length) % choices.length];
}

export function millisecondsUntilNextMeditationDay(now = new Date()): number {
  return Math.max(1, new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime() + 25);
}
