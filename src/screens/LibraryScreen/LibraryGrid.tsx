import React, {useCallback, useEffect, useRef, useState} from 'react';
import {ActivityIndicator, StyleSheet, Text, View} from 'react-native';
import {FlashList} from '@shopify/flash-list';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {AstraKeyPace} from '@astra/home-native';
import {FocusableItem} from '../../components/FocusableItem';
import {t} from '../../i18n';
import type {JellyfinMediaItem} from '../../services/jellyfin';
import {colors} from '../../theme';
import {CARD_SIZES, HomeCard} from '../HomeScreen/HomeCard';
import {GRID_COLUMNS, libraryCard} from './libraryCard';
import type {LibraryView} from './libraryQuery';
import type {CardNodes} from './useCardNodes';

/** Gap between cards and rows. */
const GRID_GAP = 14;
/** Room around the cards for the one that grows when focused. */
const GRID_PAD = 12;
/** Text size of a card's title and year, for a TV seen from across a room. */
const CAPTION_SIZE = 11;
/** Used until the grid has been measured. */
const DEFAULT_WIDTH = 760;

interface LibraryGridProps {
  items: JellyfinMediaItem[];
  view: LibraryView;
  /** The grid's list, for scrolling it to a card. */
  gridRef: React.MutableRefObject<any>;
  /** Where each card's view goes, and where focus is in the list. */
  cards: CardNodes;
  onFocusCard: (item: JellyfinMediaItem, index: number) => void;
  onPressCard: (item: JellyfinMediaItem) => void;
  /** Hold or Menu on a card. */
  onMenuCard: (item: JellyfinMediaItem) => void;
  onEndReached: () => void;
  onBlurCard?: () => void;
  /**
   * A new list may take focus as it draws. Off while a panel is open or the
   * A–Z bar has focus: the list a filter or a letter brings in must not pull
   * focus out from under them.
   */
  claimFocus?: boolean;
}

const keyExtractor = (item: JellyfinMediaItem) => item.id;

/**
 * Off: the list keeps its scroll where the TV's focus puts it. Left on, the
 * list moved the scroll to keep the cards it had in view, the TV moved it
 * back to the focused card, and the two threw the grid between two places
 * several times a second, blank in between, with no key pressed.
 */
const HOLD_POSITION_OFF = {disabled: true};
/**
 * A card view that scrolls away is let go rather than handed to another
 * title. Handed on, the view that held focus could come back as a card rows
 * away, and focus went with it, against the key being held.
 */
const RECYCLE_POOL = 0;
/**
 * Cards drawn ahead of the screen edge, about seven rows. A held key moves a
 * row each pace; a row not drawn yet when focus gets there leaves the TV to
 * send focus to whatever card is drawn, far up or down the list.
 */
const DRAW_AHEAD = 1400;

/**
 * Holding UP or DOWN moves a row at most this often, the same as pressing
 * the key again and again. Left to the TV a held key repeats faster than a
 * long grid can draw, and focus ran ahead of the screen and lost its place.
 */
export const ROW_PACE_MS = 200;

interface CardHandlers {
  item: JellyfinMediaItem;
  index: number;
  onFocus: () => void;
  onPress: () => void;
  onLongPress: () => void;
}

type GridHandlers = Pick<
  LibraryGridProps,
  'onFocusCard' | 'onPressCard' | 'onMenuCard'
>;

/**
 * One set of handlers per card, kept for as long as the card's item is, that
 * call whatever the screen handed over last. The screen draws again on every
 * focus move with fresh handlers; passing those straight to the cards would
 * redraw every card on screen each time, where only the two whose focus
 * changed need it.
 */
const useCardHandlers = (
  items: JellyfinMediaItem[],
  handlers: GridHandlers,
) => {
  const latest = useRef(handlers);
  latest.current = handlers;
  const cache = useRef(new Map<string, CardHandlers>());
  // Drops the cards a new list no longer has, so the cache never outgrows it.
  useEffect(() => {
    const ids = new Set(items.map(({id}) => id));
    for (const id of cache.current.keys()) {
      if (!ids.has(id)) {
        cache.current.delete(id);
      }
    }
  }, [items]);
  return useCallback((item: JellyfinMediaItem, index: number) => {
    const known = cache.current.get(item.id);
    if (known && known.item === item) {
      known.index = index;
      return known;
    }
    const entry: CardHandlers = {
      item,
      index,
      onFocus: () => latest.current.onFocusCard(entry.item, entry.index),
      onPress: () => latest.current.onPressCard(entry.item),
      onLongPress: () => latest.current.onMenuCard(entry.item),
    };
    cache.current.set(item.id, entry);
    return entry;
  }, []);
};

/**
 * The card the grid asks the TV to focus as it draws, and opens scrolled to.
 * Fixed while the list stays the same list: `hasTVPreferredFocus` asks for
 * focus whenever a card view shows the flag, and the grid reuses card views
 * as it scrolls, so a flag that followed focus pulled focus onto reused views
 * and threw the grid between the top and the bottom. A list that starts over
 * (a jump to a letter, a new sort or filter, the other view) takes the card
 * focus is on then, and only if nothing outside the grid holds focus then.
 */
const useOpening = (
  view: LibraryView,
  items: JellyfinMediaItem[],
  focusedIndex: number,
  claimFocus: boolean,
) => {
  const firstId = items[0]?.id;
  const opening = useRef({view, firstId, index: focusedIndex, claimFocus});
  if (opening.current.view !== view || opening.current.firstId !== firstId) {
    opening.current = {view, firstId, index: focusedIndex, claimFocus};
  }
  return opening.current;
};

/** Posters or backdrops in columns, with the title and year under each. */
/**
 * Drawn again only when what it shows changes: a focus move draws nothing
 * here, since the TV moves focus between cards on its own.
 */
export const LibraryGrid = React.memo(function LibraryGridView({
  items,
  view,
  gridRef,
  cards,
  onFocusCard,
  onPressCard,
  onMenuCard,
  onEndReached,
  onBlurCard,
  claimFocus = true,
}: LibraryGridProps) {
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  const handlersFor = useCardHandlers(items, {
    onFocusCard,
    onPressCard,
    onMenuCard,
  });
  const columns = GRID_COLUMNS[view];
  const shape = view === 'posters' ? 'poster' : 'landscape';
  const cardWidth = Math.floor(
    (width - GRID_PAD * 2 - GRID_GAP * (columns - 1)) / columns,
  );
  const imageScale = cardWidth / CARD_SIZES[shape].width;
  // AstraCardArt grows 6% about its center and carries a 2 dp gap plus
  // a 3 dp outline. Reserve the full extent even on unfocused cells so
  // moving focus never changes a recycled row's height.
  const artHeight = Math.round(CARD_SIZES[shape].height * imageScale);
  const captionGap = Math.ceil(artHeight * 0.03 + 5 * 1.06) + 2;

  /**
   * Clamped so a library that lost items while the user was away still hands
   * focus to a card that exists rather than to none of them.
   */
  const opening = useOpening(
    view,
    items,
    cards.focusedIndexRef.current,
    claimFocus,
  );
  const preferredFocusIndex = opening.claimFocus
    ? Math.max(Math.min(opening.index, items.length - 1), 0)
    : -1;

  return (
    <TVFocusGuideView
      onLayout={(event) =>
        setWidth(Math.max(1, event.nativeEvent.layout.width))
      }
      style={styles.guide}
      // DOWN on the last row stays put: left free, the TV hands focus to the
      // nearest thing below, the bottom of the A–Z bar, and every DOWN after
      // that jumps the grid a letter. The bar is reached with RIGHT.
      trapFocusDown
      // UP on the top row is the keys' to decide: the pills, or the rows
      // above when the grid starts partway in. Left free, the TV picked the
      // bar.
      trapFocusUp>
      {/* The list sits inside, so the box sees each key before it. */}
      <AstraKeyPace style={styles.guide} verticalPaceMs={ROW_PACE_MS}>
        <FlashList
          ref={gridRef}
          key={`library-grid-${view}`}
          contentContainerStyle={styles.grid}
          data={items}
          horizontal={false}
          initialScrollIndex={
            Math.max(Math.min(opening.index, items.length - 1), 0) || undefined
          }
          keyExtractor={keyExtractor}
          maintainVisibleContentPosition={HOLD_POSITION_OFF}
          maxItemsInRecyclePool={RECYCLE_POOL}
          drawDistance={DRAW_AHEAD}
          numColumns={columns}
          onEndReached={onEndReached}
          onEndReachedThreshold={1}
          renderItem={({index, item}) => {
            const card = libraryCard(item, view);
            const handlers = handlersFor(item, index);
            return (
              <View
                style={(index + 1) % columns === 0 ? styles.lastCell : styles.cell}>
                <HomeCard
                  id={item.id}
                  accent={colors.fill.accent}
                  captionSize={CAPTION_SIZE}
                  captionGap={captionGap}
                  focusRef={cards.refFor(index)}
                  imageScale={imageScale}
                  onBlur={onBlurCard}
                  onFocus={handlers.onFocus}
                  onLongPress={handlers.onLongPress}
                  onPress={handlers.onPress}
                  preferredFocus={index === preferredFocusIndex}
                  testID={`media-card-${item.name}`}
                  {...card}
                />
              </View>
            );
          }}
        />
      </AstraKeyPace>
    </TVFocusGuideView>
  );
});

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
  grid: {paddingBottom: 40, paddingHorizontal: GRID_PAD, paddingTop: GRID_PAD},
  cell: {marginBottom: GRID_GAP, marginRight: GRID_GAP},
  lastCell: {marginBottom: GRID_GAP, marginRight: 0},
  status: {alignItems: 'center', gap: 10, paddingTop: 32},
  statusText: {color: colors.text.secondary, fontSize: 13},
  button: {
    backgroundColor: colors.surface.control,
    borderRadius: 14,
    justifyContent: 'center',
    minHeight: 28,
    paddingHorizontal: 14,
  },
});
