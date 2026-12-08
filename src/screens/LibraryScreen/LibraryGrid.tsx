import React, {useCallback, useState} from 'react';
import {ActivityIndicator, StyleSheet, Text, View} from 'react-native';
import {FlashList} from '@shopify/flash-list';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {FocusableItem} from '../../components/FocusableItem';
import {t} from '../../i18n';
import type {JellyfinMediaItem} from '../../services/jellyfin';
import {colors} from '../../theme';
import {CARD_SIZES, HomeCard} from '../HomeScreen/HomeCard';
import {GRID_COLUMNS, libraryCard} from './libraryCard';
import type {LibraryView} from './libraryQuery';

/** Gap between cards and rows. */
const GRID_GAP = 12;
/** Room around the cards for the one that grows when focused. */
const GRID_PAD = 12;
/** Text size of a card's title and year, for a TV seen from across a room. */
const CAPTION_SIZE = 22;
/** Used until the grid has been measured. */
const DEFAULT_WIDTH = 760;

interface LibraryGridProps {
  items: JellyfinMediaItem[];
  view: LibraryView;
  focusedIndex: number;
  /** The grid's list, for scrolling it to a card. */
  gridRef: React.MutableRefObject<any>;
  /** The card that holds focus, and the first card, as press targets. */
  focusedCardRef: React.MutableRefObject<any>;
  firstCardRef: React.MutableRefObject<any>;
  onFocusCard: (item: JellyfinMediaItem, index: number) => void;
  onPressCard: (item: JellyfinMediaItem) => void;
  /** Hold or Menu on a card. */
  onMenuCard: (item: JellyfinMediaItem) => void;
  onEndReached: () => void;
}

const keyExtractor = (item: JellyfinMediaItem) => item.id;

/** Posters or backdrops in columns, with the title and year under each. */
export const LibraryGrid = ({
  items,
  view,
  focusedIndex,
  gridRef,
  focusedCardRef,
  firstCardRef,
  onFocusCard,
  onPressCard,
  onMenuCard,
  onEndReached,
}: LibraryGridProps) => {
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  const columns = GRID_COLUMNS[view];
  const shape = view === 'posters' ? 'poster' : 'landscape';
  const cardWidth = Math.floor(
    (width - GRID_PAD * 2 - GRID_GAP * (columns - 1)) / columns,
  );
  const imageScale = cardWidth / CARD_SIZES[shape].width;

  // The first card is the one a screen sends focus to when the bar goes; it
  // is also the focused card while focus is there.
  const firstOnly = useCallback(
    (node: any) => {
      firstCardRef.current = node;
    },
    [firstCardRef],
  );
  const firstFocused = useCallback(
    (node: any) => {
      firstCardRef.current = node;
      focusedCardRef.current = node;
    },
    [firstCardRef, focusedCardRef],
  );

  /**
   * Clamped so a library that lost items while the user was away still hands
   * focus to a card that exists rather than to none of them.
   */
  const preferredFocusIndex = Math.max(
    Math.min(focusedIndex, items.length - 1),
    0,
  );

  return (
    <TVFocusGuideView
      onLayout={(event) =>
        setWidth(Math.max(1, event.nativeEvent.layout.width))
      }
      style={styles.guide}>
      <FlashList
        ref={gridRef}
        key={`library-grid-${view}`}
        contentContainerStyle={styles.grid}
        data={items}
        horizontal={false}
        initialScrollIndex={preferredFocusIndex || undefined}
        keyExtractor={keyExtractor}
        numColumns={columns}
        onEndReached={onEndReached}
        onEndReachedThreshold={1}
        renderItem={({index, item}) => {
          const card = libraryCard(item, view);
          const focusRef =
            index === 0
              ? index === focusedIndex
                ? firstFocused
                : firstOnly
              : index === focusedIndex
              ? focusedCardRef
              : undefined;
          return (
            <View
              style={[
                styles.cell,
                {marginRight: (index + 1) % columns === 0 ? 0 : GRID_GAP},
              ]}>
              <HomeCard
                id={item.id}
                accent={colors.fill.accent}
                captionSize={CAPTION_SIZE}
                focusRef={focusRef}
                imageScale={imageScale}
                onFocus={() => onFocusCard(item, index)}
                onLongPress={() => onMenuCard(item)}
                onPress={() => onPressCard(item)}
                preferredFocus={index === preferredFocusIndex}
                testID={`media-card-${item.name}`}
                {...card}
              />
            </View>
          );
        }}
      />
    </TVFocusGuideView>
  );
};

interface LibraryStatusProps {
  isLoading: boolean;
  errorText: string | null;
  isEmpty: boolean;
  /** A search or filter is narrowing the grid. */
  narrowed: boolean;
  onRetry: () => void;
  onClearAll: () => void;
}

/** What stands in for the grid while it loads, fails or has nothing to show. */
export const LibraryStatus = ({
  isLoading,
  errorText,
  isEmpty,
  narrowed,
  onRetry,
  onClearAll,
}: LibraryStatusProps) => {
  if (isLoading) {
    return (
      <View style={styles.status} testID="library-status-loading">
        <ActivityIndicator color={colors.text.accent} size="large" />
        <Text style={styles.statusText}>{t('library.loadingItems')}</Text>
      </View>
    );
  }
  if (errorText) {
    return (
      <View style={styles.status} testID="library-status-error">
        <Text style={styles.statusText}>{errorText}</Text>
        <StatusButton
          label={t('common.retry')}
          onPress={onRetry}
          testID="library-status-retry"
        />
      </View>
    );
  }
  if (!isEmpty) {
    return null;
  }
  return (
    <View style={styles.status} testID="library-status-empty">
      <Text style={styles.statusText}>
        {narrowed ? t('library.noMatches') : t('library.empty')}
      </Text>
      {narrowed ? (
        <StatusButton
          label={t('library.clearAll')}
          onPress={onClearAll}
          testID="library-clear-all"
        />
      ) : null}
    </View>
  );
};

const StatusButton = ({
  label,
  onPress,
  testID,
}: {
  label: string;
  onPress: () => void;
  testID: string;
}) => (
  <FocusableItem
    hasTVPreferredFocus
    onPress={onPress}
    style={styles.button}
    testID={testID}>
    <Text style={styles.statusText}>{label}</Text>
  </FocusableItem>
);

const styles = StyleSheet.create({
  guide: {flex: 1},
  grid: {paddingBottom: 72, paddingHorizontal: GRID_PAD, paddingTop: GRID_PAD},
  cell: {marginBottom: GRID_GAP},
  status: {alignItems: 'center', gap: 16, paddingTop: 48},
  statusText: {color: colors.text.secondary, fontSize: 22},
  button: {
    backgroundColor: colors.surface.control,
    borderRadius: 28,
    justifyContent: 'center',
    minHeight: 56,
    paddingHorizontal: 24,
  },
});
