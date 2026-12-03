import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { C, Copy, Heading, Label, Page, Section, Tile, ds } from '@/components/seelen-design';
import {
  CALENDAR_ENTRIES_2027, type CalendarEntry2027, berlinDateKey, calendarEntryTitle,
  displayOriginalRitualText, formatCalendarDate, getCalendarEntry2027, getUpcomingRitual2027,
} from '@/lib/moon-calendar-2027';

const CATEGORIES = ['Alle', 'Neumond', 'Vollmond', 'Viertelimpulse', 'Jahreskreis'] as const;
export default function RitualsScreen() {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('Alle');
  const [onlyUpcoming, setOnlyUpcoming] = useState(false);
  const now = new Date();
  const today = berlinDateKey(now);
  const current = getUpcomingRitual2027(now);
  const visible = useMemo(() => CALENDAR_ENTRIES_2027.filter(entry => {
    if (onlyUpcoming && entry.datum < today) return false;
    const matchesCategory = category === 'Alle' || (category === 'Jahreskreis' ? entry.kind === 'jahreskreis' : category === 'Viertelimpulse' ? entry.kind === 'impuls' : entry.kind === 'mondritual' && entry.phase === category);
    const term = search.trim().toLocaleLowerCase('de-DE');
    const text = `${calendarEntryTitle(entry)} ${entry.kind === 'impuls' ? entry.impuls : entry.worum ?? ''} ${entry.kind !== 'jahreskreis' ? `${entry.phase} ${entry.zeichen}` : entry.name} ${entry.datum}`;
    return matchesCategory && (!term || text.toLocaleLowerCase('de-DE').includes(term));
  }), [category, search, onlyUpcoming, today]);
  const open = (entry: CalendarEntry2027) => router.push({ pathname: '/ritual-2027/[id]', params: { id: entry.id } });
  const currentEntry = current ? getCalendarEntry2027(current.id) : null;
  return <Page back>
    <Section><Label>Dein Jahresbegleiter · Europe/Berlin</Label><Heading>Rituale & Impulse 2027</Heading><Copy>49 Mondtermine und 9 Jahreskreisfeste. Viertel begleiten dich mit einem Impuls; zu Neu- und Vollmond findest du dein Ritual.</Copy>
      {currentEntry && <><Label>{currentEntry.datum === today ? 'Heute' : 'In den nächsten drei Tagen'}</Label><Tile title={calendarEntryTitle(currentEntry)} subtitle={formatCalendarDate(currentEntry.datum)} onPress={() => open(currentEntry)} /></>}
      <TextInput accessibilityLabel="Rituale und Impulse finden" placeholder="Rituale und Impulse finden" placeholderTextColor={C.wein} value={search} onChangeText={setSearch} returnKeyType="search" style={[ds.text, { backgroundColor: C.rosa, padding: 14, borderRadius: 22 }]} />
      <Label>Kategorie</Label><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>{CATEGORIES.map(item => <Pressable key={item} accessibilityRole="button" accessibilityState={{ selected: item === category }} onPress={() => setCategory(item)} style={{ paddingHorizontal: 17, paddingVertical: 11, borderRadius: 99, backgroundColor: item === category ? C.bordeaux : C.rosa }}><Text style={[ds.small, { color: item === category ? C.hell : C.wein }]}>{item}</Text></Pressable>)}</ScrollView>
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: onlyUpcoming }} onPress={() => setOnlyUpcoming(!onlyUpcoming)} style={{ paddingVertical: 12 }}><Text style={ds.text}>{onlyUpcoming ? '☑' : '☐'} Nur Termine ab heute</Text></Pressable><Copy style={{ fontSize: 13 }}>{visible.length} Termine · {onlyUpcoming ? 'ab heute' : 'ganzes Jahr'}</Copy>
    </Section>
    <Section>{visible.map((entry, index) => <React.Fragment key={entry.id}>
      {(index === 0 || entry.datum.slice(0, 7) !== visible[index - 1].datum.slice(0, 7)) && <Heading style={{ fontSize: 27, marginTop: 8 }}>{new Intl.DateTimeFormat('de-DE', { month: 'long', timeZone: 'Europe/Berlin' }).format(new Date(`${entry.datum}T12:00:00Z`))}</Heading>}
      <Pressable accessibilityRole="button" onPress={() => open(entry)} style={{ padding: 19, backgroundColor: C.rosa, borderRadius: 20, gap: 5 }}>
        <Label>{entry.kind === 'jahreskreis' ? 'Jahreskreis' : `${entry.phase}${entry.kind === 'impuls' ? ' · Impuls' : ' · Ritual'}`}</Label>
        <Heading style={{ fontSize: 27, lineHeight: 32 }}>{entry.kind === 'jahreskreis' ? displayOriginalRitualText(entry.titel) : calendarEntryTitle(entry)}</Heading>
        <Copy style={{ fontSize: 13 }}>{formatCalendarDate(entry.datum)}{entry.kind !== 'jahreskreis' ? ` · ${entry.uhrzeit} Uhr · ${entry.zeichen}` : ''}</Copy>
        <Copy>{entry.kind === 'impuls' ? entry.impuls : entry.kind === 'jahreskreis' ? entry.original ? displayOriginalRitualText(entry.original.kurz) : 'Kein Originalritual hinterlegt.' : entry.worum}</Copy>
      </Pressable>
    </React.Fragment>)}{visible.length === 0 && <Copy>Keine Termine für diese Auswahl gefunden.</Copy>}</Section>
  </Page>;
}
