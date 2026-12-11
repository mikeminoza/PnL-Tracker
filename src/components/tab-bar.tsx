import { router } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useEffect, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useReduceMotion } from '@/lib/motion';
import { Radius, Space, usePalette } from '@/lib/theme';

import { AccountIcon, CalendarIcon, ListIcon, OverviewIcon, PlusIcon } from './icons';
import { SyncStrip } from './sync-strip';
import { PressableScale } from './ui';

const ICONS = {
  index: OverviewIcon,
  calendar: CalendarIcon,
  trades: ListIcon,
  account: AccountIcon,
} as const;

/**
 * A floating pill of round icon buttons, with the "log a trade" button in the
 * middle in the accent green, because logging is the thing people do most.
 */
export function TabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const p = usePalette();
  const insets = useSafeAreaInsets();

  const tabs = state.routes.map((route, index) => {
    const { options } = descriptors[route.key];
    const label = typeof options.title === 'string' ? options.title : route.name;
    const focused = state.index === index;
    const Icon = ICONS[route.name as keyof typeof ICONS] ?? OverviewIcon;

    const onPress = () => {
      const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
      if (!focused && !event.defaultPrevented) navigateToTab(route.key);
    };

    return (
      <TabButton key={route.key} label={label} focused={focused} onPress={onPress}>
        <Icon color={focused ? p.ink : p.muted} size={22} strokeWidth={focused ? 2.2 : 1.9} />
      </TabButton>
    );
  });

  const logButton = (
    <PressableScale
      key="log"
      accessibilityRole="button"
      accessibilityLabel="Log a trade"
      onPress={() => router.push('/trade')}
      scaleTo={0.9}
      style={[styles.log, { backgroundColor: p.accent }]}>
      <PlusIcon color={p.onAccent} size={24} />
    </PressableScale>
  );

  // Overview, Calendar, [Log], Trades, Account
  const items = [tabs[0], tabs[1], logButton, ...tabs.slice(2)];

  return (
    <View style={{ backgroundColor: p.paper }}>
      <SyncStrip />
      <View style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, Space.md) }]}>
        <View style={[styles.pill, { backgroundColor: '#18181B', borderColor: 'rgba(255,255,255,0.07)' }]}>{items}</View>
      </View>
    </View>
  );
}

function TabButton({ label, focused, onPress, children }: { label: string; focused: boolean; onPress: () => void; children: ReactNode }) {
  const p = usePalette();
  const reduce = useReduceMotion();
  const on = useSharedValue(focused ? 1 : 0);
  useEffect(() => {
    on.set(reduce ? (focused ? 1 : 0) : withTiming(focused ? 1 : 0, { duration: 200 }));
  }, [focused, reduce, on]);
  const circle = useAnimatedStyle(() => ({ opacity: on.get(), transform: [{ scale: 0.7 + 0.3 * on.get() }] }));

  return (
    <Pressable accessibilityRole="tab" accessibilityState={{ selected: focused }} accessibilityLabel={label} onPress={onPress} style={styles.tab}>
      <Animated.View style={[styles.circle, { backgroundColor: p.raised }, circle]} />
      {/* Positioned above the highlight circle (on the web, positioned elements otherwise paint on top). */}
      <View style={styles.icon}>{children}</View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: Space.gutter,
    paddingTop: Space.sm,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: Radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 8,
    height: 66,
  },
  tab: {
    width: 50,
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circle: {
    position: 'absolute',
    width: 50,
    height: 50,
    borderRadius: 25,
  },
  icon: {
    position: 'relative',
    zIndex: 1,
  },
  log: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
