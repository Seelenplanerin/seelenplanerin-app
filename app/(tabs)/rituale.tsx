import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { C, Copy, Heading, Label, Page, Section, Tile, ds } from '@/components/seelen-design';
import { type Ritual } from '@/data/rituale-kalender';
import {
  CALENDAR_ENTRIES_2027, type CalendarEntry2027, berlinDateKey, calendarEntryTitle,
  displayOriginalRitualText, formatCalendarDate, getCalendarEntry2027, getUpcomingRitual2027,
} from '@/lib/moon-calendar-2027';
import {
  getAvailableRitualScopes, getDefaultRitualScope, getOriginalRituals, getRitualCategories,
  matchesCalendarRitual, parseOriginalRitualDate, type RitualLibraryScope,
} from '@/lib/ritual-library';

type LibraryItem = { kind: 'original'; ritual: Ritual } | { kind: 'calendar'; entry: CalendarEntry2027 };
const scopeLabel = (scope: RitualLibraryScope) => scope === 'zeitlos' ? 'Zeitlos' : scope;
function itemDate(item: LibraryItem): string | null {
  if (item.kind === 'calendar') return item.entry.datum;
  const date = parseOriginalRitualDate(item.ritual.datum);
  return date.kind === 'dated' ? date.key : null;
}

export default function RitualsScreen() {
  // As on the moon screen, the export's build date must not select the user's year.
  const [ready, setReady] = useState(false);
  useEffect(() => { setReady(true); }, []);
  return ready ? <RitualsContent /> : <Page back>{null}</Page>;
}

function RitualsContent() {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('Alle');
  const [onlyUpcoming, setOnlyUpcoming] = useState(false);
  const [selectedScope, setSelectedScope] = useState<RitualLibraryScope>(() => getDefaultRitualScope(new Date()));
  const now = new Date();
  const today = berlinDateKey(now);
  const scopes = getAvailableRitualScopes(now);
  const scope = scopes.includes(selectedScope) ? selectedScope : getDefaultRitualScope(now);
  const categories = getRitualCategories(scope, today);
  const activeCategory = categories.includes(category) ? category : 'Alle';
  const visible = useMemo<LibraryItem[]>(() => scope === '2027'
    ? CALENDAR_ENTRIES_2027.filter(entry => matchesCalendarRitual(entry, today, { category: activeCategory, search, onlyUpcoming }))
      .map(entry => ({ kind: 'calendar', entry }))
    : getOriginalRituals(scope, today, { category: activeCategory, search }).map(ritual => ({ kind: 'original', ritual })),
  [scope, activeCategory, search, onlyUpcoming, today]);
  const open = (item: LibraryItem) => item.kind === 'original'
    ? router.push({ pathname: '/ritual-original/[id]', params: { id: item.ritual.id } })
    : router.push({ pathname: '/ritual-2027/[id]', params: { id: item.entry.id } });
  const current = scope === '2027' ? getUpcomingRitual2027(now) : null;
  const currentEntry = current ? getCalendarEntry2027(current.id) : null;
  const summary = scope === '2026' ? 'Originalrituale 2026 · ab heute'
    : scope === 'zeitlos' ? 'Originalrituale · ohne festen Termin' : onlyUpcoming ? 'Termine · ab heute' : 'Termine · ganzes Jahr';

  return <Page back>
    <Section>
      <Label>Dein Jahresbegleiter · Europe/Berlin</Label>
      <Heading>{scope === '2027' ? 'Rituale & Impulse 2027' : scope === '2026' ? 'Rituale 2026' : 'Zeitlose Rituale'}</Heading>
      <Label>Jahr / Bereich</Label>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {scopes.map(item => <Pressable key={item} accessibilityRole="button" accessibilityState={{ selected: item === scope }}
          onPress={() => { setSelectedScope(item); setCategory('Alle'); }}
          style={{ paddingHorizontal: 17, paddingVertical: 11, borderRadius: 99, backgroundColor: item === scope ? C.bordeaux : C.rosa }}>
          <Text style={[ds.small, { color: item === scope ? C.hell : C.wein }]}>{scopeLabel(item)}</Text>
        </Pressable>)}
      </ScrollView>
      <Copy>{scope === '2027'
        ? '49 Mondtermine und 9 Jahreskreisfeste. Viertel begleiten dich mit einem Impuls; zu Neu- und Vollmond findest du dein Ritual.'
        : scope === '2026' ? 'Datierte Originalrituale ab heute. Vergangene Termine werden nicht angezeigt.'
          : 'Originalrituale ohne festen Termin.'}</Copy>
      {currentEntry && <><Label>{currentEntry.datum === today ? 'Heute' : 'In den nächsten drei Tagen'}</Label><Tile title={calendarEntryTitle(currentEntry)} subtitle={formatCalendarDate(currentEntry.datum)} onPress={() => open({ kind: 'calendar', entry: currentEntry })} /></>}
      <TextInput accessibilityLabel="Rituale und Impulse finden" placeholder="Rituale und Impulse finden" placeholderTextColor={C.wein} value={search} onChangeText={setSearch} returnKeyType="search" style={[ds.text, { backgroundColor: C.rosa, padding: 14, borderRadius: 22 }]} />
      <Label>Kategorie</Label>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {categories.map(item => <Pressable key={item} accessibilityRole="button" accessibilityState={{ selected: item === activeCategory }} onPress={() => setCategory(item)} style={{ paddingHorizontal: 17, paddingVertical: 11, borderRadius: 99, backgroundColor: item === activeCategory ? C.bordeaux : C.rosa }}><Text style={[ds.small, { color: item === activeCategory ? C.hell : C.wein }]}>{item}</Text></Pressable>)}
      </ScrollView>
      {scope === '2027' && <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: onlyUpcoming }} onPress={() => setOnlyUpcoming(!onlyUpcoming)} style={{ paddingVertical: 12 }}><Text style={ds.text}>{onlyUpcoming ? '☑' : '☐'} Nur Termine ab heute</Text></Pressable>}
      <Copy style={{ fontSize: 13 }}>{visible.length} {summary}</Copy>
    </Section>
    <Section>
      {/* Page owns vertical scrolling; a disabled nested list blocks web touch gestures. */}
      {visible.map((item, index) => {
          const date = scope === 'zeitlos' ? null : itemDate(item);
          const previousDate = index > 0 ? itemDate(visible[index - 1]) : null;
          const entry = item.kind === 'calendar' ? item.entry : null;
          return <View key={item.kind === 'original' ? `original-${item.ritual.id}` : item.entry.id} style={{ gap: 13 }}>
            {date && (!previousDate || date.slice(0, 7) !== previousDate.slice(0, 7)) && <Heading style={{ fontSize: 27, marginTop: 8 }}>{new Intl.DateTimeFormat('de-DE', { month: 'long', timeZone: 'Europe/Berlin' }).format(new Date(`${date}T12:00:00Z`))}</Heading>}
            <Pressable accessibilityRole="button" onPress={() => open(item)} style={{ padding: 19, backgroundColor: C.rosa, borderRadius: 20, gap: 5 }}>
              {item.kind === 'original' ? <>
                <Label>{item.ritual.kategorie}</Label>
                <Heading style={{ fontSize: 27, lineHeight: 32 }}>{item.ritual.titel}</Heading>
                <Copy style={{ fontSize: 13 }}>{date ? formatCalendarDate(date) : 'Ohne festen Termin'}</Copy>
                <Copy>{item.ritual.kurz}</Copy>
              </> : entry && <>
                <Label>{entry.kind === 'jahreskreis' ? 'Jahreskreis' : `${entry.phase}${entry.kind === 'impuls' ? ' · Impuls' : ' · Ritual'}`}</Label>
                <Heading style={{ fontSize: 27, lineHeight: 32 }}>{entry.kind === 'jahreskreis' ? displayOriginalRitualText(entry.titel) : calendarEntryTitle(entry)}</Heading>
                <Copy style={{ fontSize: 13 }}>{formatCalendarDate(entry.datum)}{entry.kind !== 'jahreskreis' ? ` · ${entry.uhrzeit} Uhr · ${entry.zeichen}` : ''}</Copy>
                <Copy>{entry.kind === 'impuls' ? entry.impuls : entry.kind === 'jahreskreis' ? entry.original ? displayOriginalRitualText(entry.original.kurz) : 'Kein Originalritual hinterlegt.' : entry.worum}</Copy>
              </>}
            </Pressable>
          </View>;
        })}
      {visible.length === 0 && <Copy>Keine Rituale oder Impulse für diese Auswahl gefunden.</Copy>}
    </Section>
  </Page>;
}
