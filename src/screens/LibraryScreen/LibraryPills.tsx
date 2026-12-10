import React from 'react';
import {StyleSheet, Text} from 'react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {FocusableItem} from '../../components/FocusableItem';
import {t} from '../../i18n';
import {colors} from '../../theme';
import type {LibrarySort} from './libraryQuery';

export type LibraryPanelId = 'search' | 'filter' | 'sort';

interface LibraryPillsProps {
  /** A search is narrowing the grid. */
  searchActive: boolean;
  filterCount: number;
  sort: LibrarySort;
  ascending: boolean;
  /** The pill each panel opened from, refocused when the panel closes. */
  pillRefs: React.MutableRefObject<Partial<Record<LibraryPanelId, any>>>;
  onOpen: (panel: LibraryPanelId) => void;
  /** Plays the library shuffled; the pill shows only when set. */
  onShuffle?: () => void;
}

const sortName = (sort: LibrarySort) =>
  t(
    sort === 'name'
      ? 'settings.name'
      : sort === 'dateAdded'
      ? 'library.dateAdded'
      : sort === 'releaseDate'
      ? 'library.releaseDate'
      : sort === 'rating'
      ? 'library.rating'
      : 'library.random',
  );

/**
 * Shuffle, Search, Filter and Sort, top right. The rest of the screen is the
 * grid. Shuffle sits leftmost so the others keep their places as it comes and
 * goes.
 */
export const LibraryPills = ({
  searchActive,
  filterCount,
  sort,
  ascending,
  pillRefs,
  onOpen,
  onShuffle,
}: LibraryPillsProps) => {
  const pill = (id: LibraryPanelId) => (node: any) => {
    pillRefs.current[id] = node;
  };
  return (
    <TVFocusGuideView style={styles.row}>
      {onShuffle ? (
        <FocusableItem
          onPress={onShuffle}
          style={styles.pill}
          testID="library-shuffle-button">
          <Text numberOfLines={1} style={styles.text}>
            {t('library.shuffle')}
          </Text>
        </FocusableItem>
      ) : null}
      <FocusableItem
        accessibilityLabel={t('library.search')}
        focusRef={pill('search')}
        onPress={() => onOpen('search')}
        style={[styles.pill, styles.iconPill, searchActive && styles.active]}
        testID="library-search-button">
        <Text style={styles.icon}>⌕</Text>
      </FocusableItem>
      <FocusableItem
        focusRef={pill('filter')}
        onPress={() => onOpen('filter')}
        style={[styles.pill, filterCount > 0 && styles.active]}
        testID="library-filter-button">
        <Text numberOfLines={1} style={styles.text}>
          {filterCount > 0
            ? t('library.filterCount', {count: filterCount})
            : t('library.filter')}
        </Text>
      </FocusableItem>
      <FocusableItem
        focusRef={pill('sort')}
        onPress={() => onOpen('sort')}
        style={styles.pill}
        testID="library-sort-button">
        <Text numberOfLines={1} style={styles.text}>
          {t('library.sortPill', {
            name: sortName(sort),
            arrow: sort === 'random' ? '' : ascending ? '↑' : '↓',
          }).trim()}
        </Text>
      </FocusableItem>
    </TVFocusGuideView>
  );
};

const styles = StyleSheet.create({
  row: {flexDirection: 'row', gap: 8, justifyContent: 'flex-end'},
  pill: {
    backgroundColor: colors.surface.control,
    borderColor: 'transparent',
    borderRadius: 14,
    borderWidth: 1.5,
    justifyContent: 'center',
    minHeight: 28,
    paddingHorizontal: 12,
  },
  iconPill: {alignItems: 'center', minWidth: 28, paddingHorizontal: 0},
  active: {borderColor: colors.border.focus},
  text: {color: colors.text.primary, fontSize: 11, fontWeight: '700'},
  icon: {color: colors.text.primary, fontSize: 15, fontWeight: '700'},
});
