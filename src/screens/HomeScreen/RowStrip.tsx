/**
 * A Home row that expands where focus sits: a dimmed sliver of the previous
 * item, the selected item wide (16:9) with its details underneath, then the
 * rest of the row as narrow posters. Only the wide spot takes focus; it
 * handles Left and Right itself and moves the poster strip with one native
 * transform, so a key press never re-lays out the row.
 */
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import {
  TVFocusGuideView,
  useTVEventHandler,
} from '@amazon-devices/react-native-kepler';
import {AstraCardArt, cardImageUrl} from '@astra/home-native';
import {normalizeKeyEvent} from '../../hooks/useRemoteInput';
import {t} from '../../i18n';
import {audioIdleGate} from '../../services/audioIdleGate';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import type {SpoilerProtection} from '../../services/storage';
import {colors} from '../../theme';
import type {CardFocusTarget} from './HomeCard';
import {chooseHeroArt} from './hero';
import {RowDetails} from './RowDetails';
import {isSpoilerMasked, toRowDetailsItem} from './rowDetailsItem';
import type {HomeRowModel} from './rows';
import {
  NARROW,
  SLIVER,
  SeeAllTarget,
  WIDE,
  clampColumn,
  columnCount,
  isSeeAllColumn,
  sliverIndex,
  stripOffset,
  trackRange,
} from './rowStrip';

/** The wide art and details wait this long after the last press. */
export const DETAILS_DELAY_MS = 120;
/** Presses closer together than this form a run; the wide art waits this long after its last press. */
export const DETAILS_RUN_DELAY_MS = 300;
const STRIP_MS = 180;
const PLACEHOLDER = colors.surface.card;

export interface RowStripProps {
  row: HomeRowModel;
  column: number;
  focused: boolean;
  accent: string;
  badges: boolean;
  spoiler: SpoilerProtection;
  nextUpIds: ReadonlySet<string>;
  onColumnChange(column: number): void;
  onSelect(item: JellyfinMediaItem): void;
  onSeeAll(target: SeeAllTarget): void;
  onMenu(item: JellyfinMediaItem): void;
  onEdgeLeft(): void;
  /** The wide spot took or lost focus, so Home can track the focused row. */
  onFocus?(): void;
  onBlur?(): void;
  /** The wide spot, so Home can move focus to this row. */
  spotRef?: React.Ref<CardFocusTarget>;
  preferredFocus?: boolean;
}

/** Poster art for the strip: an episode shows its series poster. */
const posterOf = (item: JellyfinMediaItem): string | undefined => {
  const url =
    item.type === 'Episode'
      ? item.seriesPosterUrl ?? item.imageUrl
      : item.imageUrl;
  return url ? cardImageUrl(url, NARROW.width, NARROW.height) : undefined;
};

type WideArt = {
  imageUrl?: string;
  fit: 'cover' | 'posterOnBlur';
  fillUrl?: string;
};

/** Wide art: an episode's own image, else fan art, else poster on blur. */
const wideArtOf = (item: JellyfinMediaItem): WideArt => {
  if (item.type === 'Episode' && item.imageUrl) {
    return {
      imageUrl: cardImageUrl(item.imageUrl, WIDE.width, WIDE.height),
      fit: 'cover',
    };
  }
  const art = chooseHeroArt(item);
  if (!art) {
    return {fit: 'cover'};
  }
  if (art.kind === 'cover') {
    return {
      imageUrl: cardImageUrl(art.url, WIDE.width, WIDE.height),
      fit: 'cover',
    };
  }
  return {
    imageUrl: cardImageUrl(art.url, NARROW.width, NARROW.height),
    fit: 'posterOnBlur',
    fillUrl: cardImageUrl(art.url, 24, 36),
  };
};

const SeeAllTile = ({width}: {width: number}) => (
  <View style={[styles.seeAll, {width}]}>
    <Text style={styles.seeAllText} numberOfLines={2}>
      {t('home.seeAll')}
    </Text>
    <Text style={styles.seeAllText}>→</Text>
  </View>
);

export const RowStrip = React.memo(function RowStrip({
  row,
  column: rawColumn,
  focused,
  accent,
  badges,
  spoiler,
  nextUpIds,
  onColumnChange,
  onSelect,
  onSeeAll,
  onMenu,
  onEdgeLeft,
  onFocus,
  onBlur,
  spotRef,
  preferredFocus,
}: RowStripProps) {
  const column = clampColumn(row, rawColumn);
  const count = columnCount(row);
  const height = NARROW.height;

  // The wide art and details trail the strip by DETAILS_DELAY_MS. While
  // presses keep coming faster than DETAILS_RUN_DELAY_MS apart (a held or
  // drummed D-pad), they wait for the run to stop, so a hold renders only
  // the strip.
  const [shown, setShown] = useState(column);
  const lastMove = useRef(0);
  useEffect(() => {
    if (shown === column) {
      return;
    }
    const now = Date.now();
    const inRun = now - lastMove.current < DETAILS_RUN_DELAY_MS;
    lastMove.current = now;
    const timer = setTimeout(
      () => setShown(column),
      inRun ? DETAILS_RUN_DELAY_MS : DETAILS_DELAY_MS,
    );
    return () => clearTimeout(timer);
  }, [column, shown]);
  const shownColumn = clampColumn(row, shown);

  // Only the cells a slide can show are mounted; padding keeps their place.
  const {width: screenWidth} = useWindowDimensions();
  const previous = useRef(column);
  const range = trackRange(previous.current, column, count, screenWidth);
  useEffect(() => {
    previous.current = column;
  }, [column]);

  // The spot holds item `column`; the strip starts with column+1 beside it.
  const target = stripOffset(column + 1);
  const offset = useRef(new Animated.Value(target)).current;
  useEffect(() => {
    Animated.timing(offset, {
      toValue: target,
      duration: STRIP_MS,
      useNativeDriver: true,
    }).start();
  }, [offset, target]);

  const hasFocus = useRef(false);
  const latest = useRef({column, count, focused, onColumnChange, onEdgeLeft});
  latest.current = {column, count, focused, onColumnChange, onEdgeLeft};
  useTVEventHandler((event?: {eventType?: string; eventKeyAction?: number}) => {
    const now = latest.current;
    if (!hasFocus.current || !now.focused || event?.eventKeyAction === 1) {
      return;
    }
    const action = normalizeKeyEvent(event?.eventType);
    if (action === 'right' && now.column < now.count - 1) {
      now.onColumnChange(now.column + 1);
    } else if (action === 'left') {
      if (now.column > 0) {
        now.onColumnChange(now.column - 1);
      } else {
        now.onEdgeLeft();
      }
    }
  });

  const seeAllShown = isSeeAllColumn(row, shownColumn);
  const item = seeAllShown ? undefined : row.items[shownColumn];
  const selected = isSeeAllColumn(row, column) ? undefined : row.items[column];
  const isNextUp = item ? nextUpIds.has(item.id) : false;
  const masked =
    !!item &&
    row.id === 'continue' &&
    isSpoilerMasked(item, {spoiler, isNextUp});
  // Built only when the shown item changes, so the memoized details skip
  // the strip's immediate render on each key press.
  const total = row.items.length;
  const details = useMemo(
    () =>
      item &&
      toRowDetailsItem(item, {
        spoiler,
        badges,
        isNextUp,
        position: shownColumn + 1,
        total,
      }),
    [item, spoiler, badges, isNextUp, shownColumn, total],
  );
  const sliver = sliverIndex(column);
  const sliverItem = focused && sliver !== null ? row.items[sliver] : undefined;
  const wide = item ? wideArtOf(item) : undefined;
  const focusedArt = focused && !seeAllShown;

  const press = () => {
    audioIdleGate.consumeInput();
    if (isSeeAllColumn(row, column)) {
      if (row.seeAll) {
        onSeeAll(row.seeAll);
      }
    } else if (selected) {
      onSelect(selected);
    }
  };

  return (
    <View testID={`row-strip-${row.id}`}>
      <TVFocusGuideView style={styles.line} trapFocusLeft trapFocusRight>
        {focused ? (
          <View testID={`row-sliver-${row.id}`} style={styles.sliver}>
            {sliverItem ? (
              <AstraCardArt
                imageUrl={posterOf(sliverItem)}
                width={NARROW.width}
                height={height}
                focused={false}
                accent={accent}
                placeholderColor={PLACEHOLDER}
                dim
                style={styles.sliverArt}
              />
            ) : null}
          </View>
        ) : null}
        <Pressable
          testID={`row-wide-${row.id}`}
          ref={spotRef}
          hasTVPreferredFocus={preferredFocus}
          accessibilityRole="button"
          accessibilityLabel={
            seeAllShown ? t('home.seeAll') : details?.a11y ?? row.title
          }
          onFocus={() => {
            hasFocus.current = true;
            onFocus?.();
          }}
          onBlur={() => {
            hasFocus.current = false;
            onBlur?.();
          }}
          onPress={press}
          onLongPress={selected ? () => onMenu(selected) : undefined}
          style={[
            styles.spot,
            {width: focused ? WIDE.width : NARROW.width, height},
          ]}>
          {seeAllShown ? (
            <SeeAllTile width={focused ? WIDE.width : NARROW.width} />
          ) : item && focusedArt ? (
            <AstraCardArt
              imageUrl={wide?.imageUrl}
              fit={wide?.fit}
              fillUrl={wide?.fillUrl}
              width={WIDE.width}
              height={height}
              focused
              accent={accent}
              blurred={masked}
              progress={
                item.resumePositionTicks && item.runTimeTicks
                  ? item.resumePositionTicks / item.runTimeTicks
                  : undefined
              }
              placeholderColor={PLACEHOLDER}
            />
          ) : item ? (
            <AstraCardArt
              imageUrl={posterOf(item)}
              width={NARROW.width}
              height={height}
              focused={false}
              accent={accent}
              placeholderColor={PLACEHOLDER}
            />
          ) : null}
        </Pressable>
        <View style={styles.window}>
          <Animated.View
            testID={`row-track-${row.id}`}
            style={[
              styles.track,
              {paddingLeft: range.start * (NARROW.width + NARROW.gap)},
              {transform: [{translateX: offset}]},
            ]}>
            {row.items.slice(range.start, range.end).map((stripItem) => (
              <View key={stripItem.id} style={styles.cell}>
                <AstraCardArt
                  imageUrl={posterOf(stripItem)}
                  width={NARROW.width}
                  height={height}
                  focused={false}
                  accent={accent}
                  placeholderColor={PLACEHOLDER}
                />
              </View>
            ))}
            {row.seeAll && range.end > row.items.length ? (
              <View key="see-all" style={styles.cell}>
                <SeeAllTile width={NARROW.width} />
              </View>
            ) : null}
          </Animated.View>
        </View>
      </TVFocusGuideView>
      {focused && details ? (
        <RowDetails details={details} testID={`row-details-${row.id}`} />
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  line: {flexDirection: 'row', height: NARROW.height, paddingLeft: 5},
  sliver: {width: SLIVER, overflow: 'hidden', marginRight: NARROW.gap},
  sliverArt: {marginLeft: SLIVER - NARROW.width},
  spot: {borderRadius: 4},
  window: {flex: 1, overflow: 'hidden', marginLeft: NARROW.gap},
  track: {flexDirection: 'row'},
  cell: {width: NARROW.width, marginRight: NARROW.gap},
  seeAll: {
    height: NARROW.height,
    borderRadius: 4,
    backgroundColor: colors.surface.raised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  seeAllText: {
    color: colors.text.primary,
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
});
