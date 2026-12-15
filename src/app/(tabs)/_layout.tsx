import { useRouter } from 'expo-router';
import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { Fragment } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, MAX_WIDTH, space } from '@/components/theme';
import { Icon, T, type IconName } from '@/components/ui';

const TABS: Record<string, { label: string; icon: IconName; active: IconName }> = {
  index: { label: 'Home', icon: 'home-outline', active: 'home' },
  activity: { label: 'Activity', icon: 'format-list-bulleted', active: 'format-list-bulleted' },
  budget: { label: 'Budget', icon: 'chart-donut', active: 'chart-donut' },
  debts: { label: 'Debts', icon: 'handshake-outline', active: 'handshake' },
};

function TabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  return (
    <View style={styles.bar}>
      <View style={[styles.inner, { paddingBottom: insets.bottom + 6 }]}>
        {state.routes.map((route, index) => {
          const tab = TABS[route.name];
          if (!tab) return null;
          const focused = state.index === index;
          const color = focused ? colors.gold : colors.muted;
          const open = () => {
            const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) navigateToTab(route.key);
          };
          return (
            <Fragment key={route.key}>
              {index === 2 && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Add transaction"
                  onPress={() => router.push('/add')}
                  style={({ pressed }) => [styles.add, pressed && { transform: [{ scale: 0.94 }] }]}>
                  <Icon name="plus" size={30} color={colors.onGold} />
                </Pressable>
              )}
              <Pressable accessibilityRole="tab" accessibilityLabel={tab.label} accessibilityState={{ selected: focused }} onPress={open} style={styles.tab}>
                <Icon name={focused ? tab.active : tab.icon} size={24} color={color} />
                <T color={color} style={{ fontSize: 12, lineHeight: 16 }}>
                  {tab.label}
                </T>
              </Pressable>
            </Fragment>
          );
        })}
      </View>
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="activity" />
      <Tabs.Screen name="budget" />
      <Tabs.Screen name="debts" />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: { backgroundColor: colors.surface },
  inner: { flexDirection: 'row', alignItems: 'center', paddingTop: 6, paddingHorizontal: space.sm, width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' },
  tab: { flex: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center', gap: 2 },
  add: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.gold, marginHorizontal: space.sm },
});
