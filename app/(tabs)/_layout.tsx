import React from 'react';
import { Tabs, usePathname } from 'expo-router';
import { View, Pressable, Text, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { C } from '@/components/seelen-design';
import { RoutePolicyGuard } from '@/lib/route-policy-guard';
const visible = [{ name: 'index', label: 'Heute' }, { name: 'seelenplan', label: 'Seelenplan' }, { name: 'lara', label: 'Mit Lara' }, { name: 'ich', label: 'Ich' }];
function FourTabs({ state, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const active = /\/seelenplan$/.test(pathname) ? 'seelenplan' : /\/(lara|shop)$/.test(pathname) ? 'lara' : /\/(ich|journal|community)$/.test(pathname) ? 'ich' : 'index';
  return <View style={{ backgroundColor: C.wein, paddingBottom: Platform.OS === 'web' ? 10 : Math.max(insets.bottom, 10), paddingTop: 9 }}><View style={{ flexDirection: 'row', alignSelf: 'center', width: '100%', maxWidth: 860 }}>
    {visible.map(tab => {
      const route = state.routes.find(r => r.name === tab.name)!; const focused = active === tab.name;
      return <Pressable key={tab.name} accessibilityRole="tab" accessibilityState={{ selected: focused }} accessibilityLabel={tab.label} onPress={() => {
        const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
        if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
      }} style={({ pressed }) => ({ flex: 1, minHeight: 42, alignItems: 'center', justifyContent: 'center', opacity: pressed ? .65 : 1 })}>
        <Text style={{ fontFamily: 'Jost', color: focused ? C.hell : C.puder, fontSize: 12, lineHeight: 19 }}>{tab.label}</Text><View style={{ height: 1, backgroundColor: focused ? C.gold : 'transparent', width: tab.label.length * 6, marginTop: 3 }} />
      </Pressable>;
    })}
  </View></View>;
}
export default function TabLayout() {
  return <Tabs screenLayout={({ children, route }) => <RoutePolicyGuard screenPath={route.name}>{children}</RoutePolicyGuard>} tabBar={props => <FourTabs {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: C.hell } }}>
    <Tabs.Screen name="index" options={{ title: 'Heute' }} /><Tabs.Screen name="seelenplan" options={{ title: 'Seelenplan' }} /><Tabs.Screen name="lara" options={{ title: 'Mit Lara' }} /><Tabs.Screen name="ich" options={{ title: 'Ich' }} />
    {['mond', 'rituale', 'raunaechte', 'community', 'shop', 'entdecken', 'favoriten', 'journal', 'runen'].map(name => <Tabs.Screen key={name} name={name} options={{ href: null }} />)}
  </Tabs>;
}
