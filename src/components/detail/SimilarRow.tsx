import React, {useCallback, useEffect, useRef} from 'react';
import {
  FlatList,
  LayoutChangeEvent,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {t} from '../../i18n';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import {colors} from '../../theme';
import {
  CARD_SIZES,
  CardFocusTarget,
  HomeCard,
} from '../../screens/HomeScreen/HomeCard';
import {libraryCard} from '../../screens/LibraryScreen/libraryCard';

/** Text size of a card's title and year, for a TV seen from across a room. */
const CAPTION_SIZE = 10;
const CARD_SCALE = 0.76;
const CARD_GAP = 10;

interface SimilarRowProps {
  items: JellyfinMediaItem[];
  /** The row's title; "More Like This" when a page does not name its own. */
  heading?: string;
  /**
   * The cards by item id, filled in as they mount. The page's poster menu
   * hands focus back through it, and anchors on the card that was held.
   */
  cards: React.MutableRefObject<Map<string, CardFocusTarget>>;
  onSelectItem(item: JellyfinMediaItem): void;
  /** Hold or Menu on a card; the target is that card, for the menu to anchor on. */
  onMenuItem(item: JellyfinMediaItem, target: CardFocusTarget | null): void;
  /** A card took focus, so the page can bring the row on screen. */
  onFocusArea?(): void;
  onLayout?(event: LayoutChangeEvent): void;
}

const keyExtractor = (item: JellyfinMediaItem) => item.id;
const separator = () => <View style={styles.gap} />;

interface CardHandlers {
  item: JellyfinMediaItem;
  focusRef(node: CardFocusTarget | null): void;
  onFocus(): void;
  onPress(): void;
  onLongPress(): void;
}

type RowHandlers = Pick<
  SimilarRowProps,
  'cards' | 'onSelectItem' | 'onMenuItem' | 'onFocusArea'
>;

/**
 * One set of handlers per card, kept for as long as the card's item is, that
 * call whatever the page handed over last. A page draws again with fresh
 * handlers (a series page on each episode focus); passing those straight on
 * would redraw every card in the row each time.
 */
const useCardHandlers = (items: JellyfinMediaItem[], handlers: RowHandlers) => {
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
  return useCallback((item: JellyfinMediaItem) => {
    const known = cache.current.get(item.id);
    if (known && known.item === item) {
      return known;
    }
    const entry: CardHandlers = {
      item,
      focusRef: (node) => {
        const {cards} = latest.current;
        if (node) {
          cards.current.set(entry.item.id, node);
        } else {
          cards.current.delete(entry.item.id);
        }
      },
      onFocus: () => latest.current.onFocusArea?.(),
      onPress: () => latest.current.onSelectItem(entry.item),
      onLongPress: () =>
        latest.current.onMenuItem(
          entry.item,
          latest.current.cards.current.get(entry.item.id) ?? null,
        ),
    };
    cache.current.set(item.id, entry);
    return entry;
  }, []);
};

/** Posters of similar titles; the page owns the poster menu (key 'similar'). */
export const SimilarRow = ({
  items,
  heading,
  cards,
  onSelectItem,
  onMenuItem,
  onFocusArea,
  onLayout,
}: SimilarRowProps) => {
  const handlersFor = useCardHandlers(items, {
    cards,
    onSelectItem,
    onMenuItem,
    onFocusArea,
  });
  if (items.length === 0) {
    return null;
  }
  return (
    <View onLayout={onLayout} style={styles.row} testID="similar-row">
      <Text style={styles.heading}>{heading ?? t('detail.moreLikeThis')}</Text>
      <TVFocusGuideView trapFocusLeft trapFocusRight>
        <FlatList
          contentContainerStyle={styles.list}
          data={items}
          horizontal
          ItemSeparatorComponent={separator}
          keyExtractor={keyExtractor}
          renderItem={({item}) => {
            const handlers = handlersFor(item);
            return (
              <HomeCard
                id={item.id}
                accent={colors.fill.accent}
                captionSize={CAPTION_SIZE}
                focusRef={handlers.focusRef}
                imageScale={CARD_SCALE}
                onFocus={handlers.onFocus}
                onLongPress={handlers.onLongPress}
                onPress={handlers.onPress}
                testID={`similar-card-${item.id}`}
                {...libraryCard(item, 'posters')}
              />
            );
          }}
          showsHorizontalScrollIndicator={false}
        />
      </TVFocusGuideView>
    </View>
  );
};

export const SIMILAR_CARD_SIZE = {
  width: Math.round(CARD_SIZES.poster.width * CARD_SCALE),
  height: Math.round(CARD_SIZES.poster.height * CARD_SCALE),
};

const styles = StyleSheet.create({
  row: {gap: 4},
  heading: {color: colors.text.primary, fontSize: 13, fontWeight: '700'},
  list: {paddingVertical: 4},
  gap: {width: CARD_GAP},
});
