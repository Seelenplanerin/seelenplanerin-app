import React, { ReactNode, useEffect, useRef, useState } from 'react';
import { Text, View, Pressable, StyleSheet, ScrollView, ImageSourcePropType, useWindowDimensions, TextStyle, ViewStyle, StyleProp } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { ScreenContainer } from '@/components/screen-container';

export const C = { bordeaux: '#5B1626', wein: '#3E0E1A', rosa: '#E6CFCA', puder: '#D9BDB6', hell: '#F4E6E2', gold: '#C9A267' };
export const ds = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.hell },
  scroll: { flex: 1 },
  frame: { width: '100%', maxWidth: 860, alignSelf: 'center', backgroundColor: C.hell, flexGrow: 1 },
  body: { padding: 22, gap: 13 },
  heading: { fontFamily: 'CormorantGaramond', fontSize: 32, lineHeight: 37, color: C.bordeaux },
  text: { fontFamily: 'Jost-Light', fontSize: 16, lineHeight: 24, color: C.wein },
  small: { fontFamily: 'Jost', fontSize: 13, lineHeight: 20, color: C.wein },
  eyebrow: { fontFamily: 'Jost', fontSize: 10, lineHeight: 17, letterSpacing: 2.2, textTransform: 'uppercase', color: C.wein },
  button: { backgroundColor: C.bordeaux, borderRadius: 99, paddingVertical: 14, paddingHorizontal: 20, minHeight: 50, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontFamily: 'Jost', fontSize: 16, lineHeight: 22, color: C.hell, textAlign: 'center' },
  lightButton: { backgroundColor: C.rosa },
  lightText: { color: C.wein },
  outline: { backgroundColor: 'transparent', borderWidth: 1, borderColor: C.puder },
  link: { fontFamily: 'Jost', fontSize: 15, lineHeight: 22, color: C.bordeaux, textDecorationLine: 'underline', paddingVertical: 9, textAlign: 'center' },
  tile: { backgroundColor: C.rosa, borderRadius: 20, minHeight: 88, padding: 10, flexDirection: 'row', alignItems: 'center', gap: 14 },
  thumb: { width: 66, height: 68, borderRadius: 12, backgroundColor: C.puder },
  tileText: { flex: 1, paddingVertical: 3 },
  tileTitle: { fontFamily: 'CormorantGaramond', fontSize: 25, lineHeight: 29, color: C.bordeaux },
  tileSubtitle: { fontFamily: 'Jost-Light', fontSize: 13, lineHeight: 19, color: C.wein, marginTop: 2 },
  chevron: { color: C.bordeaux, fontFamily: 'Jost-Light', fontSize: 25, marginRight: 8 },
  section: { padding: 23, gap: 13 },
  line: { borderBottomWidth: 1, borderBottomColor: C.puder },
  back: { minHeight: 44, paddingHorizontal: 22, justifyContent: 'center', backgroundColor: C.hell },
  backText: { fontFamily: 'Jost', color: C.bordeaux, fontSize: 14 },
  cardBack: { backgroundColor: C.rosa, borderWidth: 1, borderColor: C.gold, borderRadius: 12, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});

export function Page({ children, back = false, scrollResetKey }: { children: ReactNode; back?: boolean; scrollResetKey?: string }) {
  const scroll = useRef<ScrollView>(null);
  useEffect(() => { if (scrollResetKey) scroll.current?.scrollTo({ y: 0, animated: false }); }, [scrollResetKey]);
  return <ScreenContainer style={ds.page}><ScrollView ref={scroll} style={ds.scroll} contentContainerStyle={ds.frame} keyboardShouldPersistTaps="handled">
    {back && <Pressable accessibilityRole="button" accessibilityLabel="Zurück" onPress={() => router.canGoBack() ? router.back() : router.replace('/(tabs)')} style={ds.back}><Text style={ds.backText}>← Zurück</Text></Pressable>}
    {children}<View style={{ height: 28 }} />
  </ScrollView></ScreenContainer>;
}

export function Hero({ image, title, eyebrow, children, position = 'center 22%', tall = false, layout = 'standard' }: { image: ImageSourcePropType; title: string; eyebrow?: string; children?: ReactNode; position?: string; tall?: boolean; layout?: 'standard' | 'home' | 'start' }) {
  const { width, height: viewportHeight } = useWindowDimensions();
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const wide = hydrated && width > 700;
  const split = wide && layout !== 'start';
  const height = layout === 'start' ? (hydrated ? Math.max(wide ? 800 : 680, viewportHeight - 84) : 728)
    : layout === 'home' ? (wide ? 440 : hydrated ? Math.max(440, Math.min(650, width * 1300 / 866)) : 563)
    : tall ? (wide ? 480 : 400) : (wide ? 360 : 276);
  return <View testID={`hero-${layout}`} style={{ height, backgroundColor: C.wein, overflow: 'hidden' }}>
    <Image source={image} style={[StyleSheet.absoluteFill, split && { left: '48%', width: '52%' }]} contentFit="cover" contentPosition={{ top: (position.split(' ')[1] || '20%') as `${number}%`, left: '50%' }} accessibilityIgnoresInvertColors />
    <LinearGradient colors={['#3E0E1A00', '#3E0E1A38', '#3E0E1AF5']} locations={[0, .38, 1]} style={StyleSheet.absoluteFill} />
    <View testID="hero-copy" style={{ marginTop: 'auto', padding: 23, gap: 6, width: split ? '48%' : '100%' }}>
      {eyebrow && <Text style={[ds.eyebrow, { color: C.hell }]}>{eyebrow}</Text>}
      <Text accessibilityRole="header" style={[ds.heading, { color: C.hell, fontSize: 40, lineHeight: 45 }]}>{title}</Text>
      {children}
    </View>
  </View>;
}

export function Button({ title, onPress, light = false, outline = false, disabled = false }: { title: string; onPress: () => void; light?: boolean; outline?: boolean; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [ds.button, light && ds.lightButton, outline && ds.outline, { opacity: disabled ? .45 : pressed ? .75 : 1 }]}><Text style={[ds.buttonText, light && ds.lightText]}>{title}</Text></Pressable>;
}
export function Heading({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) { return <Text accessibilityRole="header" style={[ds.heading, style]}>{children}</Text>; }
export function Copy({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) { return <Text style={[ds.text, style]}>{children}</Text>; }
export function Label({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) { return <Text style={[ds.eyebrow, style]}>{children}</Text>; }
export function Tile({ title, subtitle, image, thumbnail, onPress }: { title: string; subtitle?: string; image?: ImageSourcePropType; thumbnail?: ReactNode; onPress: () => void }) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [ds.tile, { opacity: pressed ? .72 : 1 }]}>
    {thumbnail || (image ? <Image source={image} style={ds.thumb} contentFit="cover" contentPosition={{ top: '25%', left: '50%' }} /> : null)}
    <View style={ds.tileText}><Text style={ds.tileTitle}>{title}</Text>{!!subtitle && <Text style={ds.tileSubtitle}>{subtitle}</Text>}</View><Text accessible={false} style={ds.chevron}>›</Text>
  </Pressable>;
}
export function Section({ children, tone = 'hell', style }: { children: ReactNode; tone?: keyof typeof C; style?: StyleProp<ViewStyle> }) { return <View style={[ds.section, { backgroundColor: C[tone] }, style]}>{children}</View>; }
