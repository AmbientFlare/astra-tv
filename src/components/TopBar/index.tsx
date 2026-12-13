import React from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {useTVEventHandler} from '@amazon-devices/react-native-kepler';
import type {RailItem} from '../../navigation/railItems';
import {normalizeKeyEvent} from '../../hooks/useRemoteInput';
import {colors} from '../../theme';

export const TOP_BAR_HEIGHT = 28;

interface TopBarProps {
  items: readonly RailItem[];
  activeId: string;
  accent: string;
  onSelect(id: string): void;
  /** Down from the bar: back to the content's remembered place. */
  onExitDown(): void;
  /** The active tab, so the shell can move focus into the bar. */
  activeRef?: React.Ref<any>;
}

// Every main rail destination is a tab, so nothing the rail offers is out of
// reach in this layout; the profile sits on the right with the icons.
const isTab = (item: RailItem) =>
  item.group === 'main' && item.id !== 'profile';
const isIcon = (item: RailItem) =>
  item.id === 'profile' || item.group === 'bottom';

/**
 * Top-bar navigation: the Astra mark, pill tabs for the rail's main
 * destinations, and the profile, Tailscale and Settings on the right. Plain
 * React Native.
 */
export const TopBar = ({
  items,
  activeId,
  accent,
  onSelect,
  onExitDown,
  activeRef,
}: TopBarProps) => {
  const [focused, setFocused] = React.useState<string | null>(null);
  const focusId = items.some(
    (item) => item.id === activeId && (isTab(item) || isIcon(item)),
  )
    ? activeId
    : 'home';

  useTVEventHandler((event) => {
    if (focused && event.eventKeyAction !== 1) {
      if (normalizeKeyEvent(event.eventType) === 'down') {
        onExitDown();
      }
    }
  });

  const pill = (item: RailItem, kind: 'tab' | 'icon') => {
    const active = item.id === activeId;
    const lit = item.id === focused;
    return (
      <Pressable
        key={item.id}
        ref={item.id === focusId ? activeRef : undefined}
        testID={`top-${kind}-${item.id}`}
        accessibilityLabel={item.label}
        accessibilityRole="button"
        onFocus={() => setFocused(item.id)}
        onBlur={() => setFocused((id) => (id === item.id ? null : id))}
        onPress={() => onSelect(item.id)}
        style={[
          styles.pill,
          active && styles.active,
          lit && {backgroundColor: accent},
        ]}>
        <Text style={[styles.label, (active || lit) && styles.labelOn]}>
          {item.label}
        </Text>
        {item.badge ? (
          <View
            style={[
              styles.badge,
              item.badge === 'ok' ? styles.badgeOk : styles.badgeWarn,
            ]}
          />
        ) : null}
      </Pressable>
    );
  };

  return (
    <View style={styles.bar} testID="top-bar">
      <Text style={styles.mark}>Astra</Text>
      <View style={styles.tabs}>
        {items.filter(isTab).map((item) => pill(item, 'tab'))}
      </View>
      <View style={styles.icons}>
        {items.filter(isIcon).map((item) => pill(item, 'icon'))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  bar: {
    height: TOP_BAR_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
  },
  mark: {
    color: colors.text.primary,
    fontSize: 16,
    fontWeight: '700',
    marginRight: 16,
  },
  tabs: {flex: 1, flexDirection: 'row', justifyContent: 'center', gap: 6},
  icons: {flexDirection: 'row', gap: 6},
  pill: {
    height: 26,
    paddingHorizontal: 12,
    borderRadius: 13,
    flexDirection: 'row',
    alignItems: 'center',
  },
  active: {backgroundColor: colors.surface.raised},
  label: {color: colors.text.secondary, fontSize: 14},
  labelOn: {color: colors.text.primary},
  badge: {width: 7, height: 7, borderRadius: 4, marginLeft: 6},
  badgeOk: {backgroundColor: colors.text.success},
  badgeWarn: {backgroundColor: colors.text.warning},
});
