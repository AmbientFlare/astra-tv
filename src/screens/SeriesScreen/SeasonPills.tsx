import React, {useCallback, useRef, useState} from 'react';
import {ScrollView, StyleSheet, Text, View} from 'react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {AstraPressTarget} from '@astra/home-native';
import {t} from '../../i18n';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import {colors} from '../../theme';
import {seasonBadge} from './seriesModel';

interface SeasonPillsProps {
  seasons: JellyfinMediaItem[];
  selectedId: string | null;
  onSelect(season: JellyfinMediaItem): void;
  onFocusPill?(): void;
}

const Pill = React.memo(function PillView({
  season,
  selected,
  onSelect,
  onFocusPill,
}: {
  season: JellyfinMediaItem;
  selected: boolean;
  onSelect(season: JellyfinMediaItem): void;
  onFocusPill?(): void;
}) {
  const [focused, setFocused] = useState(false);
  const badge = seasonBadge(season);
  const label =
    season.indexNumber === 0 || season.indexNumber === undefined
      ? season.name
      : t('series.season', {n: season.indexNumber});
  return (
    <AstraPressTarget
      accessibilityRole="button"
      onBlur={() => setFocused(false)}
      onFocus={() => {
        setFocused(true);
        onFocusPill?.();
      }}
      onPress={() => onSelect(season)}
      style={[
        styles.pill,
        selected && styles.pillSelected,
        focused && styles.pillFocused,
      ]}
      testID={`season-pill-${season.id}`}>
      <Text style={[styles.text, focused && styles.textFocused]}>{label}</Text>
      {badge ? (
        <View style={styles.badge} testID={`season-badge-${season.id}`}>
          <Text style={styles.badgeText}>
            {badge.kind === 'done' ? '✓' : badge.count}
          </Text>
        </View>
      ) : null}
    </AstraPressTarget>
  );
});

/** One pill per season; the open season stays marked while focus moves on. */
export const SeasonPills = ({
  seasons,
  selectedId,
  onSelect,
  onFocusPill,
}: SeasonPillsProps) => {
  // The page hands over fresh handlers each time it draws; the pills keep
  // these, so a focus move elsewhere on the page leaves them alone.
  const latest = useRef({onSelect, onFocusPill});
  latest.current = {onSelect, onFocusPill};
  const select = useCallback(
    (season: JellyfinMediaItem) => latest.current.onSelect(season),
    [],
  );
  const focusPill = useCallback(() => latest.current.onFocusPill?.(), []);
  return (
    // Both ends hold: with nothing further along, the TV drops to the episodes.
    <TVFocusGuideView trapFocusLeft trapFocusRight>
      <ScrollView
        contentContainerStyle={styles.list}
        horizontal
        showsHorizontalScrollIndicator={false}
        testID="season-pills">
        {seasons.map((season) => (
          <Pill
            key={season.id}
            season={season}
            selected={season.id === selectedId}
            onSelect={select}
            onFocusPill={focusPill}
          />
        ))}
      </ScrollView>
    </TVFocusGuideView>
  );
};

const styles = StyleSheet.create({
  list: {gap: 6, paddingVertical: 4},
  pill: {
    alignItems: 'center',
    backgroundColor: colors.surface.glass,
    borderRadius: 13,
    flexDirection: 'row',
    gap: 6,
    minHeight: 26,
    paddingHorizontal: 12,
  },
  pillSelected: {backgroundColor: colors.fill.track},
  pillFocused: {backgroundColor: colors.surface.pill},
  text: {color: colors.text.primary, fontSize: 11, fontWeight: '700'},
  textFocused: {color: colors.text.onAccent},
  badge: {
    alignItems: 'center',
    backgroundColor: colors.fill.seasonCount,
    borderRadius: 8,
    height: 16,
    justifyContent: 'center',
    minWidth: 16,
    paddingHorizontal: 4,
  },
  badgeText: {color: colors.text.primary, fontSize: 9, fontWeight: '700'},
});
