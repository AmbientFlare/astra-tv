import React, {useState} from 'react';
import {ScrollView, StyleSheet, Text, View} from 'react-native';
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

const Pill = ({
  season,
  selected,
  onSelect,
  onFocusPill,
}: {
  season: JellyfinMediaItem;
  selected: boolean;
  onSelect(season: JellyfinMediaItem): void;
  onFocusPill?(): void;
}) => {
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
};

/** One pill per season; the open season stays marked while focus moves on. */
export const SeasonPills = ({
  seasons,
  selectedId,
  onSelect,
  onFocusPill,
}: SeasonPillsProps) => (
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
        onSelect={onSelect}
        onFocusPill={onFocusPill}
      />
    ))}
  </ScrollView>
);

const styles = StyleSheet.create({
  list: {gap: 16, paddingVertical: 8},
  pill: {
    alignItems: 'center',
    backgroundColor: colors.surface.glass,
    borderRadius: 28,
    flexDirection: 'row',
    gap: 10,
    minHeight: 56,
    paddingHorizontal: 28,
  },
  pillSelected: {backgroundColor: colors.fill.track},
  pillFocused: {backgroundColor: colors.surface.pill},
  text: {color: colors.text.primary, fontSize: 22, fontWeight: '700'},
  textFocused: {color: colors.text.onAccent},
  badge: {
    alignItems: 'center',
    backgroundColor: colors.fill.seasonCount,
    borderRadius: 14,
    height: 28,
    justifyContent: 'center',
    minWidth: 28,
    paddingHorizontal: 6,
  },
  badgeText: {color: colors.text.primary, fontSize: 16, fontWeight: '700'},
});
