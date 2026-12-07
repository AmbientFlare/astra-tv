import React, {useCallback, useRef} from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {FlashList, FlashListRef, ListRenderItem} from '@shopify/flash-list';
import {formatUnplayedBadge} from '../../components/MediaCard';
import {
  OnNowProgram,
  formatClockTime,
  programProgress,
} from '../../services/jellyfin/liveTv';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import type {HomeRowId, SpoilerProtection} from '../../services/storage';
import {colors} from '../../theme';
import {formatRuntimeShort} from '../../utils/duration';
import {CARD_GAP, CARD_SIZES, CardFocusTarget, HomeCard} from './HomeCard';
import {HomeRowModel, ROW_HEIGHT} from './rows';

const episodeCode = (item: JellyfinMediaItem): string | undefined => {
  if (item.type !== 'Episode') {
    return undefined;
  }
  const season = item.parentIndexNumber;
  const episode = item.indexNumber;
  if (season == null || episode == null) {
    return undefined;
  }
  return `S${String(season).padStart(2, '0')}E${String(episode).padStart(
    2,
    '0',
  )}`;
};

const keyExtractor = (item: JellyfinMediaItem) => item.id;
const gap = () => <View style={styles.gap} />;

interface HomeRowProps {
  row: HomeRowModel;
  preferredItemId?: string;
  accent: string;
  nextUpIds: ReadonlySet<string>;
  spoiler: SpoilerProtection;
  onCardFocus(row: HomeRowModel, col: number): void;
  onCardBlur(rowId: HomeRowId, itemId: string): void;
  onActivate(row: HomeRowModel, item: JellyfinMediaItem): void;
  onOpenItem(item: JellyfinMediaItem): void;
  registerCard(
    rowId: HomeRowId,
    itemId: string,
    target: CardFocusTarget | null,
  ): void;
  registerRow(
    rowId: HomeRowId,
    scroll: ((column: number) => void) | null,
  ): void;
  onNow?: ReadonlyMap<string, OnNowProgram>;
}

export const HomeRow = React.memo(function HomeRow({
  row,
  preferredItemId,
  accent,
  nextUpIds,
  spoiler,
  onCardFocus,
  onCardBlur,
  onActivate,
  onOpenItem,
  registerCard,
  registerRow,
  onNow,
}: HomeRowProps) {
  const list = useRef<FlashListRef<JellyfinMediaItem> | null>(null);
  const scrollTo = useCallback(
    (column: number) => {
      const offset = column * (CARD_SIZES[row.shape].width + CARD_GAP);
      list.current?.scrollToOffset({offset, animated: false});
    },
    [row.shape],
  );
  const setList = useCallback(
    (target: FlashListRef<JellyfinMediaItem> | null) => {
      list.current = target;
      registerRow(row.id, target ? scrollTo : null);
    },
    [registerRow, row.id, scrollTo],
  );

  const renderItem: ListRenderItem<JellyfinMediaItem> = ({item, index}) => {
    const code = episodeCode(item);
    const program = onNow?.get(item.id);
    const progress = program
      ? programProgress(program)
      : item.resumePositionTicks && item.runTimeTicks
      ? item.resumePositionTicks / item.runTimeTicks
      : undefined;
    const timeLeft =
      item.resumePositionTicks && item.runTimeTicks
        ? formatRuntimeShort(
            Math.max(0, item.runTimeTicks - item.resumePositionTicks),
          )
        : undefined;
    const subtitle = program
      ? `${program.channel.name} · ${formatClockTime(program.endTime)}`
      : row.shape === 'landscape'
      ? [code, timeLeft].filter(Boolean).join(' · ')
      : item.productionYear
      ? String(item.productionYear)
      : item.seriesName;
    const blurred =
      row.id === 'continue' &&
      spoiler !== 'off' &&
      item.type === 'Episode' &&
      !item.isPlayed &&
      nextUpIds.has(item.id);
    return (
      <HomeCard
        id={item.id}
        title={item.name}
        subtitle={subtitle || undefined}
        imageUrl={
          row.shape === 'landscape'
            ? item.backdropUrl ?? item.imageUrl
            : item.imageUrl
        }
        shape={row.shape}
        accent={accent}
        progress={progress}
        cornerPill={
          program?.channel.number ??
          (row.shape === 'landscape' ? code : undefined)
        }
        countPill={formatUnplayedBadge(item.seasonUnplayedCount)}
        blurred={blurred}
        preferredFocus={item.id === preferredItemId}
        focusRef={(target) => registerCard(row.id, item.id, target)}
        onFocus={() => onCardFocus(row, index)}
        onBlur={() => onCardBlur(row.id, item.id)}
        onPress={() => onActivate(row, item)}
        onLongPress={row.id === 'continue' ? () => onOpenItem(item) : undefined}
      />
    );
  };

  return (
    <View style={styles.row} testID={`home-row-${row.id}`}>
      <Text style={styles.heading} numberOfLines={1}>
        {row.title}
      </Text>
      <TVFocusGuideView
        style={{height: ROW_HEIGHT[row.shape]}}
        trapFocusUp
        trapFocusDown>
        <FlashList
          ref={setList}
          horizontal
          data={row.items}
          renderItem={renderItem}
          keyExtractor={keyExtractor}
          ItemSeparatorComponent={gap}
          contentContainerStyle={styles.cards}
          drawDistance={300}
          showsHorizontalScrollIndicator={false}
        />
      </TVFocusGuideView>
    </View>
  );
});

const styles = StyleSheet.create({
  row: {paddingTop: 4, paddingBottom: 5},
  heading: {
    color: colors.text.primary,
    fontSize: 12,
    fontWeight: '600',
    marginLeft: 5,
    marginBottom: 5,
  },
  cards: {paddingHorizontal: 5, paddingTop: 4},
  gap: {width: CARD_GAP},
});
