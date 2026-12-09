import React, {useState} from 'react';
import {ScrollView} from 'react-native';

import {GlassPanel, GlassRow} from '../../components/GlassPanel';
import {t} from '../../i18n';
import type {JellyfinGenre} from '../../services/jellyfin/types';
import {
  activeFilterCount,
  EMPTY_FILTERS,
  type LibraryFilters,
  type QualityFilter,
  type WatchedFilter,
} from './libraryQuery';

type Drill = 'watched' | 'genres' | 'decades' | 'ratings' | 'quality';

interface FilterPanelProps {
  filters: LibraryFilters;
  genres: JellyfinGenre[];
  ratings: string[];
  decades: number[];
  onChange: (filters: LibraryFilters) => void;
  onClose: () => void;
}

interface Option {
  key: string;
  label: string;
  selected: boolean;
  onPress: () => void;
}

const toggle = <T,>(list: T[], value: T): T[] =>
  list.includes(value) ? list.filter((v) => v !== value) : [...list, value];

const watchedLabel = (value: WatchedFilter) =>
  t(
    value === 'all'
      ? 'library.all'
      : value === 'watched'
      ? 'library.watched'
      : 'library.unwatched',
  );

const qualityLabel = (value: QualityFilter) =>
  value === 'any'
    ? t('library.any')
    : value === '4k'
    ? t('library.fourKHdr')
    : t('library.hd');

const decadeLabel = (decade: number) => t('library.decadeLabel', {decade});

/**
 * The filters, one row each. A row with a list opens it in place of the
 * rows; Back returns to the rows before it closes the panel.
 */
export const FilterPanel = ({
  filters,
  genres,
  ratings,
  decades,
  onChange,
  onClose,
}: FilterPanelProps) => {
  const [drill, setDrill] = useState<Drill | null>(null);
  // Clearing removes the row that held focus, so focus goes back to the top.
  const [clears, setClears] = useState(0);
  // Back lands on the row that was drilled into.
  const [cameFrom, setCameFrom] = useState<Drill | null>(null);
  const set = (patch: Partial<LibraryFilters>) =>
    onChange({...filters, ...patch});

  const drillTitle: Record<Drill, string> = {
    watched: t('library.watched'),
    genres: t('library.genres'),
    decades: t('library.decade'),
    ratings: t('library.ageRating'),
    quality: t('library.quality'),
  };

  if (drill) {
    const options: Option[] =
      drill === 'watched'
        ? (['all', 'unwatched', 'watched'] as const).map((value) => ({
            key: value,
            label: watchedLabel(value),
            selected: filters.watched === value,
            onPress: () => set({watched: value}),
          }))
        : drill === 'quality'
        ? (['any', '4k', 'hd'] as const).map((value) => ({
            key: value,
            label: qualityLabel(value),
            selected: filters.quality === value,
            onPress: () => set({quality: value}),
          }))
        : drill === 'genres'
        ? genres.map((genre) => ({
            key: genre.id,
            label: genre.name,
            selected: filters.genreIds.includes(genre.id),
            onPress: () => set({genreIds: toggle(filters.genreIds, genre.id)}),
          }))
        : drill === 'decades'
        ? decades.map((decade) => ({
            key: String(decade),
            label: decadeLabel(decade),
            selected: filters.decades.includes(decade),
            onPress: () => set({decades: toggle(filters.decades, decade)}),
          }))
        : ratings.map((rating) => ({
            key: rating,
            label: rating,
            selected: filters.ratings.includes(rating),
            onPress: () => set({ratings: toggle(filters.ratings, rating)}),
          }));
    const multi =
      drill === 'genres' || drill === 'decades' || drill === 'ratings';

    return (
      <GlassPanel
        focusKey={drill}
        title={drillTitle[drill]}
        onClose={() => setDrill(null)}>
        <GlassRow
          first
          label={`‹ ${t('common.back')}`}
          onPress={() => setDrill(null)}
          testID="filter-back"
        />
        <ScrollView>
          {options.map((option) => (
            <GlassRow
              accessibilityRole={multi ? 'checkbox' : 'radio'}
              checked={option.selected}
              key={option.key}
              label={option.label}
              onPress={option.onPress}
              testID={`filter-option-${option.key}`}
              value={option.selected ? '✓' : undefined}
            />
          ))}
        </ScrollView>
      </GlassPanel>
    );
  }

  const listValue = (count: number) =>
    count === 0 ? t('library.any') : t('library.selectedCount', {count});
  const rows: Array<{id: Drill; label: string; value: string}> = [
    {
      id: 'watched',
      label: t('library.watched'),
      value: watchedLabel(filters.watched),
    },
    ...(genres.length
      ? [
          {
            id: 'genres' as const,
            label: t('library.genres'),
            value: listValue(filters.genreIds.length),
          },
        ]
      : []),
    ...(decades.length
      ? [
          {
            id: 'decades' as const,
            label: t('library.decade'),
            value: listValue(filters.decades.length),
          },
        ]
      : []),
    ...(ratings.length
      ? [
          {
            id: 'ratings' as const,
            label: t('library.ageRating'),
            value: listValue(filters.ratings.length),
          },
        ]
      : []),
    {
      id: 'quality',
      label: t('library.quality'),
      value: qualityLabel(filters.quality),
    },
  ];

  const landing = rows.some((row) => row.id === cameFrom)
    ? cameFrom
    : rows[0].id;

  return (
    <GlassPanel
      focusKey={`top${clears}`}
      title={t('library.filter')}
      onClose={onClose}>
      {rows.map((row) => (
        <GlassRow
          first={row.id === landing}
          key={row.id}
          label={row.label}
          onPress={() => {
            setCameFrom(row.id);
            setDrill(row.id);
          }}
          testID={`filter-row-${row.id}`}
          value={row.value}
        />
      ))}
      <GlassRow
        accessibilityRole="switch"
        checked={filters.favorites}
        label={t('library.favoritesOnly')}
        onPress={() => set({favorites: !filters.favorites})}
        testID="filter-favorites"
        value={
          filters.favorites ? t('library.switchOn') : t('library.switchOff')
        }
      />
      <GlassRow
        accessibilityRole="switch"
        checked={filters.hasSubtitles}
        label={t('library.hasSubtitles')}
        onPress={() => set({hasSubtitles: !filters.hasSubtitles})}
        testID="filter-subtitles"
        value={
          filters.hasSubtitles ? t('library.switchOn') : t('library.switchOff')
        }
      />
      {activeFilterCount(filters) > 0 && (
        <GlassRow
          label={t('library.clearAll')}
          onPress={() => {
            onChange(EMPTY_FILTERS);
            setCameFrom(null);
            setClears((n) => n + 1);
          }}
          testID="filter-clear"
        />
      )}
    </GlassPanel>
  );
};
