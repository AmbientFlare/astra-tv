import {cardMetrics} from '../../services/telemetry/cardMetrics';
/**
 * A Home row that expands where focus sits: a dimmed sliver of the previous
 * item, the selected item wide (16:9) with its details underneath, then the
 * rest of the row as narrow posters. Every item rides one belt that one
 * native-driven value slides; where the spot sits the belt has a bump, so
 * the case coming in opens out and rises as the one leaving shrinks back.
 * Only the spot takes focus; it handles Left and Right itself, so a key
 * press never re-lays out the row.
 */
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  Animated,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import {
  TVFocusGuideView,
  useTVEventHandler,
} from '@amazon-devices/react-native-kepler';
import {AstraCardArt, AstraPressTarget, cardImageUrl} from '@astra/home-native';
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
  BELT_RAISE,
  BELT_SPOT_X,
  NARROW,
  SeeAllTarget,
  WIDE,
  beltMotion,
  beltRange,
  clampColumn,
  columnCount,
  isSeeAllColumn,
} from './rowStrip';

/** The wide art and details wait this long after the last press. */
export const DETAILS_DELAY_MS = 120;
/** Presses closer together than this form a run; the wide art waits this long after its last press. */
export const DETAILS_RUN_DELAY_MS = 300;
const STRIP_MS = 180;
const WIDE_FADE_MS = 150;
/** Room above and below the belt for the raised spot. */
const RISE_ROOM = 8;
/** The focus ring is 3 dp wide and sits 2 dp outside the raised art. */
const RING_WIDTH = 3;
const RING_OUTSET = 2 + RING_WIDTH;
export const ROW_STRIP_FOCUS_TOP_OUTSET =
  (NARROW.height * (BELT_RAISE - 1)) / 2 + RING_OUTSET;
/** The row's left inset; the sliver starts here. */
const INSET = 5;
const PLACEHOLDER = colors.surface.card;
/** The wide art shows the poster and frame beneath until it loads. */
const CLEAR = colors.scrim.none;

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

/** The wide art follows the belt: it fades in as its case slides onto the
 * spot and out as it slides off, so one case's art crossfades into the next. */
const WideLayer = ({
  index,
  position,
  testID,
  children,
}: {
  index: number;
  position: Animated.Value;
  testID: string;
  children: React.ReactNode;
}) => {
  const [fade] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(fade, {
      toValue: 1,
      duration: WIDE_FADE_MS,
      useNativeDriver: true,
    }).start();
  }, [fade]);
  const opacity = useMemo(
    () =>
      Animated.multiply(
        fade,
        position.interpolate({
          inputRange: [index - 1, index, index + 1],
          outputRange: [0, 1, 0],
          extrapolate: 'clamp',
        }),
      ),
    [fade, position, index],
  );
  return (
    <Animated.View testID={testID} style={[styles.wide, {opacity}]}>
      {children}
    </Animated.View>
  );
};

/**
 * One case on the belt: a frame that opens out at the spot, the poster (or
 * the See all tile) centred on it. It draws its own poster from plain values,
 * so a key press that leaves a case where it was does not draw it again.
 */
const BeltCell = React.memo(function BeltCellView({
  id,
  index,
  position,
  focused,
  posterUrl,
  accent,
  seeAll,
  wide,
}: {
  id: string;
  index: number;
  position: Animated.Value;
  focused: boolean;
  posterUrl?: string;
  accent: string;
  seeAll?: boolean;
  wide?: React.ReactNode;
}) {
  const motion = useMemo(() => {
    const m = beltMotion(index, focused);
    return {
      translateX: position.interpolate(m.translateX),
      frameScale: position.interpolate(m.frameScale),
      raise: position.interpolate(m.raise),
      opacity: position.interpolate(m.opacity),
    };
  }, [index, focused, position]);
  return (
    <Animated.View
      testID={`row-cell-${id}`}
      style={[
        styles.cell,
        {
          opacity: motion.opacity,
          transform: [{translateX: motion.translateX}, {scale: motion.raise}],
        },
      ]}>
      <Animated.View
        style={[
          styles.frame,
          {
            backgroundColor: seeAll ? colors.surface.raised : PLACEHOLDER,
            transform: [{scaleX: motion.frameScale}],
          },
        ]}
      />
      <View style={styles.poster}>
        {seeAll ? (
          <SeeAllTile width={NARROW.width} />
        ) : (
          <AstraCardArt
            {...cardMetrics}
            imageUrl={posterUrl}
            width={NARROW.width}
            height={NARROW.height}
            focused={false}
            accent={accent}
            placeholderColor={PLACEHOLDER}
          />
        )}
      </View>
      {wide}
    </Animated.View>
  );
});

export const RowStrip = React.memo(function RowStripView({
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
  // the strip; the last case's details hide until then rather than ride along.
  const [shown, setShown] = useState(column);
  const [running, setRunning] = useState(false);
  const lastMove = useRef(0);
  useEffect(() => {
    if (shown === column) {
      return;
    }
    const now = Date.now();
    const inRun = now - lastMove.current < DETAILS_RUN_DELAY_MS;
    lastMove.current = now;
    if (inRun) {
      setRunning(true);
    }
    const timer = setTimeout(
      () => {
        setShown(column);
        setRunning(false);
      },
      inRun ? DETAILS_RUN_DELAY_MS : DETAILS_DELAY_MS,
    );
    return () => clearTimeout(timer);
  }, [column, shown]);
  const shownColumn = clampColumn(row, shown);

  // Only the cells the belt can show are mounted; each places itself.
  const {width: screenWidth} = useWindowDimensions();
  const previous = useRef(column);
  const range = beltRange(previous.current, column, count, screenWidth);
  useEffect(() => {
    previous.current = column;
  }, [column]);

  // The belt position: the column the spot holds, slid natively.
  const [position] = useState(() => new Animated.Value(column));
  useEffect(() => {
    Animated.timing(position, {
      toValue: column,
      duration: STRIP_MS,
      useNativeDriver: true,
    }).start();
  }, [position, column]);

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
  // The spot's wide art, with its neighbours' loaded beside it and unseen,
  // so a single step crossfades between two images already drawn.
  const wideLayers = useMemo(() => {
    const layers = new Map<number, React.ReactNode>();
    if (!focused) {
      return layers;
    }
    for (const index of [shownColumn - 1, shownColumn, shownColumn + 1]) {
      const wideItem = row.items[index];
      if (!wideItem) {
        continue;
      }
      const art = wideArtOf(wideItem);
      const blurred =
        (row.id === 'continue' || row.id === 'nextUp') &&
        isSpoilerMasked(wideItem, {
          spoiler,
          isNextUp: nextUpIds.has(wideItem.id),
        });
      layers.set(
        index,
        <WideLayer
          key={wideItem.id}
          index={index}
          position={position}
          testID={
            index === shownColumn
              ? `row-wide-art-${row.id}`
              : `row-wide-art-${row.id}-${index}`
          }>
          <AstraCardArt
            {...cardMetrics}
            imageUrl={art.imageUrl}
            fit={art.fit}
            fillUrl={art.fillUrl}
            width={WIDE.width}
            height={height}
            focused={false}
            accent={accent}
            blurred={blurred}
            progress={
              wideItem.resumePositionTicks && wideItem.runTimeTicks
                ? wideItem.resumePositionTicks / wideItem.runTimeTicks
                : undefined
            }
            placeholderColor={CLEAR}
          />
        </WideLayer>,
      );
    }
    return layers;
  }, [
    focused,
    shownColumn,
    row.items,
    row.id,
    spoiler,
    nextUpIds,
    position,
    height,
    accent,
  ]);

  const cells: React.ReactNode[] = [];
  for (let index = range.start; index < range.end; index += 1) {
    const cellItem = row.items[index];
    cells.push(
      cellItem ? (
        <BeltCell
          key={cellItem.id}
          id={cellItem.id}
          index={index}
          position={position}
          focused={focused}
          posterUrl={posterOf(cellItem)}
          accent={accent}
          wide={wideLayers.get(index)}
        />
      ) : (
        <BeltCell
          key="see-all"
          id="see-all"
          index={index}
          position={position}
          focused={focused}
          accent={accent}
          seeAll
        />
      ),
    );
  }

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
        <View style={styles.belt}>
          <View testID={`row-belt-${row.id}`} style={styles.track}>
            {cells}
          </View>
        </View>
        {/* Beside the spot, not in it: the spot clips what it holds. */}
        {focused ? (
          <View testID={`row-ring-${row.id}`} style={styles.ring} />
        ) : null}
        <AstraPressTarget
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
          onLongPress={() => {
            if (selected && !audioIdleGate.consumeInput()) {
              onMenu(selected);
            }
          }}
          style={[styles.spot, focused ? styles.spotWide : styles.spotNarrow]}
        />
      </TVFocusGuideView>
      {focused && details ? (
        <View
          testID={`row-details-box-${row.id}`}
          style={running ? styles.hidden : styles.shown}>
          <RowDetails details={details} testID={`row-details-${row.id}`} />
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  line: {height: NARROW.height},
  shown: {opacity: 1},
  hidden: {opacity: 0},
  belt: {
    position: 'absolute',
    left: INSET,
    right: 0,
    top: -RISE_ROOM,
    bottom: -RISE_ROOM,
    overflow: 'hidden',
  },
  track: {flex: 1},
  cell: {
    position: 'absolute',
    left: 0,
    top: RISE_ROOM,
    width: WIDE.width,
    height: NARROW.height,
  },
  frame: {...StyleSheet.absoluteFillObject, borderRadius: 4},
  poster: {
    position: 'absolute',
    left: (WIDE.width - NARROW.width) / 2,
    top: 0,
  },
  wide: StyleSheet.absoluteFillObject,
  spot: {position: 'absolute', top: 0, height: NARROW.height, borderRadius: 4},
  spotWide: {left: INSET + BELT_SPOT_X, width: WIDE.width},
  spotNarrow: {left: INSET, width: NARROW.width},
  ring: {
    position: 'absolute',
    left:
      INSET + BELT_SPOT_X - (WIDE.width * (BELT_RAISE - 1)) / 2 - RING_OUTSET,
    top: -ROW_STRIP_FOCUS_TOP_OUTSET,
    width: WIDE.width * BELT_RAISE + RING_OUTSET * 2,
    height: NARROW.height * BELT_RAISE + RING_OUTSET * 2,
    borderColor: colors.text.primary,
    borderWidth: RING_WIDTH,
    borderRadius: 4 * BELT_RAISE + RING_OUTSET,
  },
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
