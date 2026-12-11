import React from 'react';
import {ScrollView} from 'react-native';

import {GlassHeading, GlassPanel, GlassRow} from '../../components/GlassPanel';
import {t} from '../../i18n';
import type {LibrarySort, LibraryView} from './libraryQuery';

interface SortState {
  sort: LibrarySort;
  ascending: boolean;
  view: LibraryView;
}

interface SortPanelProps extends SortState {
  onChange: (next: SortState) => void;
  onClose: () => void;
}

const tick = (on: boolean) => (on ? '✓' : undefined);

/** Sort order and grid style, changed as each choice is made. */
export const SortPanel = ({
  sort,
  ascending,
  view,
  onChange,
  onClose,
}: SortPanelProps) => {
  const sorts: Array<{label: string; value: LibrarySort}> = [
    {label: t('settings.name'), value: 'name'},
    {label: t('library.dateAdded'), value: 'dateAdded'},
    {label: t('library.releaseDate'), value: 'releaseDate'},
    {label: t('library.rating'), value: 'rating'},
    {label: t('library.random'), value: 'random'},
  ];
  const views: Array<{label: string; value: LibraryView}> = [
    {label: t('library.displayPosters'), value: 'posters'},
    {label: t('library.displayBackdrops'), value: 'backdrops'},
  ];

  return (
    <GlassPanel title={t('library.sortBy')} onClose={onClose}>
      {/* Nine rows run past the bottom of the TV; focus scrolls the list. */}
      <ScrollView>
        {sorts.map((option, index) => (
          <GlassRow
            accessibilityRole="radio"
            checked={sort === option.value}
            first={index === 0}
            key={option.value}
            label={option.label}
            onPress={() => onChange({sort: option.value, ascending, view})}
            testID={`sort-${option.value}`}
            value={tick(sort === option.value)}
          />
        ))}
        {sort !== 'random' &&
          [true, false].map((value) => (
            <GlassRow
              accessibilityRole="radio"
              checked={ascending === value}
              key={String(value)}
              label={t(value ? 'library.ascending' : 'library.descending')}
              onPress={() => onChange({sort, ascending: value, view})}
              testID={value ? 'sort-ascending' : 'sort-descending'}
              value={tick(ascending === value)}
            />
          ))}
        <GlassHeading label={t('library.display')} />
        {views.map((option) => (
          <GlassRow
            accessibilityRole="radio"
            checked={view === option.value}
            key={option.value}
            label={option.label}
            onPress={() => onChange({sort, ascending, view: option.value})}
            testID={`view-${option.value}`}
            value={tick(view === option.value)}
          />
        ))}
      </ScrollView>
    </GlassPanel>
  );
};
