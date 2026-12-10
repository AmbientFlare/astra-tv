import React from 'react';
import {
  FlatList,
  LayoutChangeEvent,
  StyleSheet,
  Text,
  View,
} from 'react-native';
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
const CAPTION_SIZE = 18;
const CARD_SCALE = 1.5;
const CARD_GAP = 16;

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
  if (items.length === 0) {
    return null;
  }
  return (
    <View onLayout={onLayout} style={styles.row} testID="similar-row">
      <Text style={styles.heading}>{heading ?? t('detail.moreLikeThis')}</Text>
      <FlatList
        contentContainerStyle={styles.list}
        data={items}
        horizontal
        ItemSeparatorComponent={separator}
        keyExtractor={keyExtractor}
        renderItem={({item}) => (
          <HomeCard
            id={item.id}
            accent={colors.fill.accent}
            captionSize={CAPTION_SIZE}
            focusRef={(node: CardFocusTarget | null) => {
              if (node) {
                cards.current.set(item.id, node);
              } else {
                cards.current.delete(item.id);
              }
            }}
            imageScale={CARD_SCALE}
            onFocus={onFocusArea}
            onLongPress={() =>
              onMenuItem(item, cards.current.get(item.id) ?? null)
            }
            onPress={() => onSelectItem(item)}
            testID={`similar-card-${item.id}`}
            {...libraryCard(item, 'posters')}
          />
        )}
        showsHorizontalScrollIndicator={false}
      />
    </View>
  );
};

export const SIMILAR_CARD_SIZE = {
  width: Math.round(CARD_SIZES.poster.width * CARD_SCALE),
  height: Math.round(CARD_SIZES.poster.height * CARD_SCALE),
};

const styles = StyleSheet.create({
  row: {gap: 12},
  heading: {color: colors.text.primary, fontSize: 24, fontWeight: '700'},
  list: {paddingVertical: 8},
  gap: {width: CARD_GAP},
});
