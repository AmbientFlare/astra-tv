import React, {useCallback, useEffect, useRef, useState} from 'react';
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
import {ROW_STRIP_FOCUS_TOP_OUTSET, RowStrip} from './RowStrip';
import {SeeAllTarget, clampColumn, isSeeAllColumn} from './rowStrip';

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
  /** Hold or Menu on a card: its quick actions.  */
  onPosterMenu?(row: HomeRowModel, item: JellyfinMediaItem): void;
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
  /** File badges in the focused row's details. */
  badges?: boolean;
  onSeeAll?(target: SeeAllTarget): void;
  onEdgeLeft?(): void;
}

/** Poster and landscape rows expand where focus sits; see RowStrip. */
export const usesStrip = (row: HomeRowModel) =>
  row.shape === 'poster' || row.shape === 'landscape';

const noop = () => undefined;

const StripRow = ({
  row,
  preferredItemId,
  accent,
  nextUpIds,
  spoiler,
  onCardFocus,
  onCardBlur,
  onActivate,
  onOpenItem,
  onPosterMenu,
  registerCard,
  registerRow,
  badges = true,
  onSeeAll = noop,
  onEdgeLeft = noop,
}: HomeRowProps) => {
  const preferredIndex = preferredItemId
    ? row.items.findIndex(({id}) => id === preferredItemId)
    : -1;
  const [column, setColumn] = useState(Math.max(0, preferredIndex));
  const [focused, setFocused] = useState(false);
  const current = clampColumn(row, column);
  const itemId = isSeeAllColumn(row, current)
    ? undefined
    : row.items[current]?.id;

  // Home moves focus by item: the spot answers for whichever item it holds.
  const spot = useRef<CardFocusTarget | null>(null);
  const setSpot = useCallback((target: CardFocusTarget | null) => {
    spot.current = target;
  }, []);
  useEffect(() => {
    if (!itemId || !spot.current) {
      return;
    }
    registerCard(row.id, itemId, spot.current);
    return () => registerCard(row.id, itemId, null);
  }, [itemId, registerCard, row.id]);
  useEffect(() => {
    registerRow(row.id, (col) => setColumn(col));
    return () => registerRow(row.id, null);
  }, [registerRow, row.id]);

  const changeColumn = useCallback(
    (next: number) => {
      setColumn(next);
      if (!isSeeAllColumn(row, next)) {
        onCardFocus(row, next);
      }
    },
    [onCardFocus, row],
  );

  return (
    <View style={styles.row} testID={`home-row-${row.id}`}>
      <Text style={[styles.heading, styles.stripHeading]} numberOfLines={1}>
        {row.title}
      </Text>
      <RowStrip
        row={row}
        column={current}
        focused={focused}
        accent={accent}
        badges={badges}
        spoiler={spoiler}
        nextUpIds={nextUpIds}
        onColumnChange={changeColumn}
        onSelect={(item) => onActivate(row, item)}
        onSeeAll={onSeeAll}
        onMenu={(item) =>
          onPosterMenu ? onPosterMenu(row, item) : onOpenItem(item)
        }
        onEdgeLeft={onEdgeLeft}
        onFocus={() => {
          setFocused(true);
          if (itemId) {
            onCardFocus(row, current);
          }
        }}
        onBlur={() => {
          setFocused(false);
          if (itemId) {
            onCardBlur(row.id, itemId);
          }
        }}
        spotRef={setSpot}
        preferredFocus={preferredIndex >= 0}
      />
    </View>
  );
};

export const HomeRow = React.memo(function HomeRowView(props: HomeRowProps) {
  // The row list recycles cells across rows; a new row starts fresh.
  return usesStrip(props.row) ? (
    <StripRow key={props.row.id} {...props} />
  ) : (
    <CardRow {...props} />
  );
});

const CardRow = function CardRow({
  row,
  preferredItemId,
  accent,
  nextUpIds,
  spoiler,
  onCardFocus,
  onCardBlur,
  onActivate,
  onPosterMenu,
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
      (row.id === 'continue' || row.id === 'nextUp') &&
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
        countPill={
          formatUnplayedBadge(item.seasonUnplayedCount) ??
          (item.isPlayed && !program ? '✓' : undefined)
        }
        blurred={blurred}
        preferredFocus={item.id === preferredItemId}
        focusRef={(target) => registerCard(row.id, item.id, target)}
        onFocus={() => onCardFocus(row, index)}
        onBlur={() => onCardBlur(row.id, item.id)}
        onPress={() => onActivate(row, item)}
        onLongPress={
          onPosterMenu && !program ? () => onPosterMenu(row, item) : undefined
        }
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
};

/** The empty space under a row's cards. */
export const ROW_PAD_BOTTOM = 5;
const HEADING_GAP = 5;

const styles = StyleSheet.create({
  row: {paddingTop: 4, paddingBottom: ROW_PAD_BOTTOM},
  heading: {
    color: colors.text.primary,
    fontSize: 17,
    fontWeight: '600',
    marginLeft: 5,
    marginBottom: HEADING_GAP,
  },
  stripHeading: {marginBottom: HEADING_GAP + ROW_STRIP_FOCUS_TOP_OUTSET},
  cards: {paddingHorizontal: 5, paddingTop: 4},
  gap: {width: CARD_GAP},
});
