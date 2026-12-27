import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  AppState,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import {useTVEventHandler} from '@amazon-devices/react-native-kepler';
import {HERO_HEIGHT, RAIL_COLLAPSED} from '@astra/home-native';
import {LoadingOrError} from '../../components/LoadingOrError';
import {NOTICE_ENABLED} from '../../config/app';
import {nullNoticeProvider} from '../../features/stageNotice/nullProvider';
import {useStageNotice} from '../../features/stageNotice/useStageNotice';
import {normalizeKeyEvent} from '../../hooks/useRemoteInput';
import {getLocale, t} from '../../i18n';
import {
  CONTENT_GAP,
  SAFE_X,
  SAFE_Y,
  ShellContext,
} from '../../navigation/AppShell';
import type {JellyfinLibrary, JellyfinMediaItem} from '../../services/jellyfin';
import type {LiveTvChannel} from '../../services/jellyfin/liveTv';
import {
  defaultUserPreferences,
  HomeRowId,
  ServerProfile,
  UserPreferences,
} from '../../services/storage';
import {accentHex, colors} from '../../theme';
import {HomePosition, launchFocus, verticalTarget} from './focus';
import type {CardFocusTarget} from './HomeCard';
import {HomeHero} from './HomeHero';
import {homeBack, HomeState} from './homeFocus';
import {HomeRow, ROW_PAD_BOTTOM, usesStrip} from './HomeRow';
import {PosterMenuLayer} from '../../components/posterActions/PosterMenuLayer';
import type {HomeRowModel} from './rows';
import type {SeeAllTarget} from './rowStrip';
import {useHomeContent} from './useHomeContent';
import {usePosterMenu} from './usePosterMenu';

export interface HomeReadyParts {
  heroReady: 'drawn' | 'none';
  rowsReady: boolean;
}

interface HomeScreenProps {
  serverProfile: ServerProfile | null;
  libraries?: JellyfinLibrary[];
  /** False while the server's library list is still loading. */
  librariesReady?: boolean;
  liveTvReady?: boolean;
  hasLiveTv?: boolean;
  preferences?: UserPreferences;
  /** Libraries hidden in Astra; defaults to the preferences' list. */
  hiddenLibraryIds?: string[];
  /** Libraries left out of Home's rows; defaults to the preferences' choice. */
  rowHiddenLibraryIds?: readonly string[];
  onPlayItem?: (
    item: JellyfinMediaItem,
    options?: {mediaSourceId?: string; fromStart?: boolean},
  ) => void;
  onOpenItem?: (item: JellyfinMediaItem) => void;
  onPlayChannel?: (channel: LiveTvChannel, channels: LiveTvChannel[]) => void;
  onSeeAll?: (target: SeeAllTarget) => void;
  /** Reports what has drawn, for the launch splash. */
  onReady?: (parts: HomeReadyParts) => void;
  registerBack?: (handler: () => boolean) => () => void;
}

interface FocusedCard {
  rowId: HomeRowId;
  itemId: string;
}

const NO_LIBRARIES: JellyfinLibrary[] = [];
/** The focused row's top sits this far below the safe top. */
const ROW_TOP_GAP = 16;
const SHIFT_MS = 250;
const HOME_WAIT_MS = 8000;

export const HomeScreen = ({
  serverProfile,
  libraries = NO_LIBRARIES,
  librariesReady = true,
  liveTvReady = true,
  hasLiveTv = false,
  preferences = defaultUserPreferences,
  hiddenLibraryIds = preferences.hiddenRailLibraryIds,
  rowHiddenLibraryIds,
  onPlayItem,
  onPlayChannel,
  onOpenItem,
  onSeeAll,
  onReady,
  registerBack,
}: HomeScreenProps) => {
  const {focusRail, registerContentReturn} = useContext(ShellContext);
  const {
    rows: loadedRows,
    programs,
    nextUpIds,
    heroItems,
    heroEntry,
    isLoading,
    error: loadError,
    retry,
  } = useHomeContent(
    serverProfile,
    preferences.homeRows,
    libraries,
    hasLiveTv,
    getLocale(),
    hiddenLibraryIds,
    librariesReady,
    rowHiddenLibraryIds,
    preferences.musicEnabled,
  );
  // Keep requests parallel, but mount the focusable rows and hero together.
  // Never cover a screen the viewer is already navigating during a refresh.
  const [revealed, setRevealed] = useState<ServerProfile | null>(null);
  const [timedOut, setTimedOut] = useState<ServerProfile | null>(null);
  const settled =
    librariesReady && liveTvReady && heroItems !== null && !isLoading;
  const launchReady =
    !serverProfile ||
    revealed === serverProfile ||
    settled ||
    timedOut === serverProfile;
  useEffect(() => {
    if (launchReady) {
      setRevealed(serverProfile);
      return;
    }
    const timer = setTimeout(() => setTimedOut(serverProfile), HOME_WAIT_MS);
    return () => clearTimeout(timer);
  }, [launchReady, serverProfile]);
  const hasHero = Boolean(heroItems?.length && heroEntry);
  const stalled = Boolean(
    serverProfile &&
      timedOut === serverProfile &&
      !settled &&
      !hasHero &&
      !loadedRows.length,
  );
  const error =
    loadError ??
    (stalled ? t('home.loadRowFailed', {title: t('home.home')}) : null);
  const {notice, notifyFocusMove, notifyLeaveHome} = useStageNotice({
    enabled: NOTICE_ENABLED,
    provider: nullNoticeProvider,
    homeReady: launchReady,
  });
  const accent = accentHex(preferences.accentColor);
  const byChannelId = useMemo(
    () => new Map(programs.map((program) => [program.channel.id, program])),
    [programs],
  );

  // The hero reaches the screen's edges, under the floating menu; its text
  // starts clear of the collapsed rail.
  const textInset = RAIL_COLLAPSED + CONTENT_GAP;
  const heroTop = -SAFE_Y;
  const rowsShift = ROW_TOP_GAP - (heroTop + HERO_HEIGHT);
  const {height: windowHeight} = useWindowDimensions();
  // The rows run to the screen's bottom edge, where the row after the focused
  // one sits, leaving the middle to the details.
  const listHeight = windowHeight - SAFE_Y - ROW_TOP_GAP;

  const [mode, setModeState] = useState<HomeState>('hero');
  const modeRef = useRef<HomeState>('hero');
  const setMode = useCallback((next: HomeState) => {
    modeRef.current = next;
    setModeState(next);
  }, []);
  const [shift] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(shift, {
      toValue: hasHero && mode === 'rows' ? rowsShift : 0,
      duration: SHIFT_MS,
      useNativeDriver: true,
    }).start();
  }, [hasHero, mode, rowsShift, shift]);

  // The shift only lifts the hero until its bottom meets Row 1's gap, so it
  // fades out on the way up rather than leave that edge on screen.
  const heroOpacity = useMemo(
    () =>
      shift.interpolate({
        inputRange: [rowsShift, 0],
        outputRange: [0, 1],
        extrapolate: 'clamp',
      }),
    [rowsShift, shift],
  );

  const pill = useRef<View | null>(null);
  const targets = useRef(new Map<HomeRowId, Map<string, CardFocusTarget>>());
  const rowScrolls = useRef(new Map<HomeRowId, (column: number) => void>());
  const focused = useRef<FocusedCard | null>(null);
  // Home shows two rows at a time: the focused one at the top and the one
  // below it. The row above waits just off screen for Up.
  const anchoredRow = useRef(-1);
  const [topRow, setTopRow] = useState(0);
  const contentFocused = useRef(false);
  const remembered = useRef(new Map<HomeRowId, number>());
  const pending = useRef<(FocusedCard & {column: number}) | null>(null);
  const launched = useRef<ServerProfile | null>(null);

  const posterMenu = usePosterMenu({
    serverProfile,
    rows: loadedRows,
    play: (item, options) => onPlayItem?.(item, options),
    openItem: (item) => onOpenItem?.(item),
    focusCard: (rowId, itemId) =>
      targets.current.get(rowId)?.get(itemId)?.requestTVFocus?.(),
  });
  const rows = posterMenu.rows;
  const {openMenu} = posterMenu;
  const openPosterMenu = useCallback(
    (row: HomeRowModel, item: JellyfinMediaItem) =>
      openMenu(row, item, targets.current.get(row.id)?.get(item.id) ?? null),
    [openMenu],
  );

  const requestPendingFocus = useCallback(() => {
    const next = pending.current;
    if (!next) {
      return;
    }
    const target = targets.current.get(next.rowId)?.get(next.itemId);
    if (target?.requestTVFocus) {
      pending.current = null;
      target.requestTVFocus();
    }
  }, []);

  const registerCard = useCallback(
    (rowId: HomeRowId, itemId: string, target: CardFocusTarget | null) => {
      const rowTargets =
        targets.current.get(rowId) ?? new Map<string, CardFocusTarget>();
      if (target) {
        rowTargets.set(itemId, target);
        targets.current.set(rowId, rowTargets);
        if (
          pending.current?.rowId === rowId &&
          pending.current.itemId === itemId
        ) {
          requestAnimationFrame(requestPendingFocus);
        }
      } else {
        rowTargets.delete(itemId);
        if (rowTargets.size === 0) {
          targets.current.delete(rowId);
        }
      }
    },
    [requestPendingFocus],
  );

  const registerRow = useCallback(
    (rowId: HomeRowId, scroll: ((column: number) => void) | null) => {
      if (scroll) {
        rowScrolls.current.set(rowId, scroll);
        if (pending.current?.rowId === rowId) {
          scroll(pending.current.column);
        }
      } else {
        rowScrolls.current.delete(rowId);
      }
    },
    [],
  );

  // Exiting only sends the app to the background, and a relaunch resumes
  // it; the rows start from their first titles again, as on a fresh launch.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'background') {
        return;
      }
      remembered.current.clear();
      rowScrolls.current.forEach((scroll) => scroll(0));
      const current = focused.current;
      const first = rows.find(({id}) => id === current?.rowId)?.items[0];
      if (current && first) {
        focused.current = {rowId: current.rowId, itemId: first.id};
      }
    });
    return () => subscription.remove();
  }, [rows]);

  const scrollToRow = useCallback((index: number) => {
    anchoredRow.current = index;
    setTopRow(index);
  }, []);

  useEffect(() => {
    const current = focused.current;
    if (!current || modeRef.current !== 'rows') return;
    const index = rows.findIndex(({id}) => id === current.rowId);
    // A late row or a programme refresh can change the list while the user
    // stays on the same card. Keep that card's row on the anchor.
    if (index >= 0 && index !== anchoredRow.current) scrollToRow(index);
  }, [rows, scrollToRow]);

  const requestFocus = useCallback(
    ({row: index, col}: HomePosition) => {
      const row = rows[index];
      const item = row?.items[col];
      if (!item) {
        return;
      }
      setMode('rows');
      pending.current = {rowId: row.id, itemId: item.id, column: col};
      if (anchoredRow.current !== index) {
        scrollToRow(index);
      }
      if (!targets.current.get(row.id)?.has(item.id)) {
        rowScrolls.current.get(row.id)?.(col);
      }
      requestAnimationFrame(requestPendingFocus);
    },
    [requestPendingFocus, rows, scrollToRow, setMode],
  );

  const focusHero = useCallback(() => {
    setMode('hero');
    pending.current = null;
    anchoredRow.current = -1;
    setTopRow(0);
    requestAnimationFrame(() =>
      (pill.current as CardFocusTarget | null)?.requestTVFocus?.(),
    );
  }, [setMode]);

  /** Row 1, at the column it was left on. */
  const focusFirstRow = useCallback(() => {
    const index = rows.findIndex(({items}) => items.length > 0);
    const row = rows[index];
    if (!row) {
      return;
    }
    const col = Math.min(
      remembered.current.get(row.id) ?? 0,
      row.items.length - 1,
    );
    requestFocus({row: index, col});
  }, [requestFocus, rows]);

  const returnToContent = useCallback(() => {
    if (hasHero && modeRef.current === 'hero') {
      focusHero();
      return;
    }
    const previous = focused.current;
    const index = rows.findIndex((row) => row.id === previous?.rowId);
    const col =
      rows[index]?.items.findIndex(({id}) => previous?.itemId === id) ?? -1;
    if (index >= 0 && col >= 0) {
      requestFocus({row: index, col});
    } else {
      const first = launchFocus(rows, hasHero);
      if (first === 'hero') {
        focusHero();
      } else if (first !== 'rail') {
        requestFocus(first);
      }
    }
  }, [focusHero, hasHero, requestFocus, rows]);

  useEffect(
    () => registerContentReturn(returnToContent),
    [registerContentReturn, returnToContent],
  );
  useEffect(() => notifyLeaveHome, [notifyLeaveHome]);

  const first = launchFocus(rows, hasHero);
  useEffect(() => {
    if (!serverProfile || !launchReady || launched.current === serverProfile) {
      return;
    }
    launched.current = serverProfile;
    const initial = launchFocus(rows, hasHero);
    if (initial === 'hero') {
      focusHero();
    } else if (initial === 'rail') {
      if (!error) {
        focusRail();
      }
    } else if (!contentFocused.current) {
      requestFocus(initial);
    }
  }, [
    error,
    focusHero,
    focusRail,
    hasHero,
    launchReady,
    requestFocus,
    rows,
    serverProfile,
  ]);

  const handleCardFocus = useCallback(
    (row: HomeRowModel, column: number) => {
      const item = row.items[column];
      if (!item) {
        return;
      }
      const previous = focused.current;
      contentFocused.current = true;
      focused.current = {rowId: row.id, itemId: item.id};
      remembered.current.set(row.id, column);
      if (modeRef.current !== 'rows') {
        setMode('rows');
      }
      if (
        previous &&
        (previous.rowId !== row.id || previous.itemId !== item.id)
      ) {
        notifyFocusMove();
      }
      const index = rows.findIndex(({id}) => id === row.id);
      if (index >= 0 && index !== anchoredRow.current) {
        scrollToRow(index);
      }
    },
    [notifyFocusMove, rows, scrollToRow, setMode],
  );

  const handleCardBlur = useCallback((rowId: HomeRowId, itemId: string) => {
    if (focused.current?.rowId === rowId && focused.current.itemId === itemId) {
      contentFocused.current = false;
    }
  }, []);

  const handleHeroFocus = useCallback(() => {
    // A See all tile reports no card blur, so the hero closes that out.
    contentFocused.current = false;
    if (modeRef.current !== 'hero') {
      setMode('hero');
      notifyFocusMove();
    }
  }, [notifyFocusMove, setMode]);
  const noop = useCallback(() => undefined, []);

  const handleBack = useCallback(() => {
    if (hasHero) {
      if (contentFocused.current && homeBack(modeRef.current) === 'toHero') {
        focusHero();
        return true;
      }
      return false;
    }
    const initial = launchFocus(rows, false);
    if (
      !contentFocused.current ||
      initial === 'rail' ||
      initial === 'hero' ||
      rows[initial.row]?.id === focused.current?.rowId
    ) {
      return false;
    }
    requestFocus(initial);
    return true;
  }, [focusHero, hasHero, requestFocus, rows]);
  useEffect(() => registerBack?.(handleBack), [handleBack, registerBack]);

  const openItem = useCallback(
    (item: JellyfinMediaItem) => onOpenItem?.(item),
    [onOpenItem],
  );
  const seeAll = useCallback(
    (target: SeeAllTarget) => onSeeAll?.(target),
    [onSeeAll],
  );
  const edgeLeft = useCallback(() => {
    notifyFocusMove();
    focusRail();
  }, [focusRail, notifyFocusMove]);

  useTVEventHandler((event) => {
    if (
      event.eventKeyAction === 1 ||
      event.eventType?.endsWith('_up') ||
      !contentFocused.current ||
      // The hero handles its own keys.
      modeRef.current === 'hero'
    ) {
      return;
    }
    const card = focused.current;
    const rowIndex = rows.findIndex(({id}) => id === card?.rowId);
    const row = rows[rowIndex];
    const col = row?.items.findIndex(({id}) => id === card?.itemId) ?? -1;
    if (!row || col < 0) {
      return;
    }
    const action = normalizeKeyEvent(event.eventType);
    const firstRow = rows.findIndex(({items}) => items.length > 0);
    if (
      action === 'left' &&
      col === 0 &&
      // A strip row reports its own left edge.
      !usesStrip(row)
    ) {
      edgeLeft();
    } else if (action === 'up' && rowIndex <= firstRow && hasHero) {
      focusHero();
    } else if (action === 'up' || action === 'down') {
      const targetIndex = rowIndex + (action === 'up' ? -1 : 1);
      const targetRow = rows[targetIndex];
      const target = verticalTarget(rows, {row: rowIndex, col}, action, {
        [targetIndex]: targetRow
          ? remembered.current.get(targetRow.id)
          : undefined,
      });
      if (target) {
        requestFocus(target);
      }
    }
  });

  const activate = useCallback(
    (row: HomeRowModel, item: JellyfinMediaItem) => {
      if (row.id === 'onNow') {
        const program = byChannelId.get(item.id);
        if (program) {
          onPlayChannel?.(
            program.channel,
            programs.map(({channel}) => channel),
          );
        }
      } else if (row.id === 'continue' || row.id === 'nextUp') {
        onPlayItem?.(item);
      } else {
        openItem(item);
      }
    },
    [byChannelId, onPlayChannel, onPlayItem, openItem, programs],
  );

  const renderRow = (item: HomeRowModel, index: number) => (
    <View
      key={item.id}
      testID={`home-row-slot-${item.id}`}
      style={
        index < topRow
          ? styles.rowAbove
          : index > topRow
          ? styles.rowBelow
          : null
      }>
      <HomeRow
        row={item}
        preferredItemId={
          launchReady &&
          first !== 'rail' &&
          first !== 'hero' &&
          first.row === index
            ? item.items[first.col]?.id
            : undefined
        }
        accent={accent}
        nextUpIds={nextUpIds}
        spoiler={preferences.spoilerProtection}
        badges={preferences.showTechnicalBadges}
        onCardFocus={handleCardFocus}
        onCardBlur={handleCardBlur}
        onActivate={activate}
        onOpenItem={openItem}
        onPosterMenu={openPosterMenu}
        onSeeAll={seeAll}
        onEdgeLeft={edgeLeft}
        registerCard={registerCard}
        registerRow={registerRow}
        onNow={item.id === 'onNow' ? byChannelId : undefined}
      />
    </View>
  );

  // What has drawn, for the launch splash: the hero's first frame (or no
  // hero at all) and Rows 1-2.
  // The fully-drawn mark itself is recorded when the splash lets go.
  const [heroDrawn, setHeroDrawn] = useState(false);
  const reportDrawn = useCallback(() => setHeroDrawn(true), []);
  useEffect(() => {
    if (!launchReady || (hasHero && !heroDrawn)) {
      return;
    }
    onReady?.({heroReady: hasHero ? 'drawn' : 'none', rowsReady: true});
  }, [hasHero, heroDrawn, launchReady, onReady]);

  if (!launchReady) {
    return (
      <View style={[styles.screen, styles.loading]} testID="home-screen">
        <LoadingOrError
          isLoading
          loadingText={t('app.loading')}
          testID="home-initial"
        />
      </View>
    );
  }

  return (
    <View style={styles.screen} testID="home-screen">
      <Animated.View style={{transform: [{translateY: shift}]}}>
        {hasHero && heroItems && heroEntry ? (
          <Animated.View
            testID="home-hero-frame"
            style={{
              marginTop: heroTop,
              marginLeft: -(SAFE_X + textInset),
              marginRight: -SAFE_X,
              opacity: heroOpacity,
            }}>
            <HomeHero
              items={heroItems}
              entry={heroEntry}
              shown={mode === 'hero'}
              accent={accent}
              notice={notice}
              textInset={textInset}
              pillRef={pill}
              preferredFocus={
                launchReady && first === 'hero' && mode === 'hero'
              }
              onOpen={openItem}
              onLeft={edgeLeft}
              onDown={focusFirstRow}
              onFocus={handleHeroFocus}
              onBlur={noop}
              onFullyDrawn={reportDrawn}
            />
          </Animated.View>
        ) : null}
        <View
          testID="home-rows"
          style={[
            styles.rows,
            {height: listHeight},
            hasHero ? null : styles.listWithoutHero,
          ]}>
          {rows.length ? (
            rows
              .slice(Math.max(0, topRow - 1), topRow + 2)
              .map((row, offset) =>
                renderRow(row, Math.max(0, topRow - 1) + offset),
              )
          ) : (
            <LoadingOrError
              emptyText={t('home.noLibraries')}
              errorText={error}
              hasTVPreferredFocus={Boolean(error)}
              isEmpty={!isLoading && !error}
              isLoading={isLoading && !stalled}
              loadingText={t('app.loading')}
              onRetry={() => {
                launched.current = null;
                setRevealed(null);
                setTimedOut(null);
                retry();
              }}
              testID="home-libraries"
            />
          )}
        </View>
      </Animated.View>
      <PosterMenuLayer accent={accent} {...posterMenu.layer} />
    </View>
  );
};

const styles = StyleSheet.create({
  loading: {justifyContent: 'center', alignItems: 'center'},
  screen: {flex: 1, backgroundColor: colors.surface.screen},
  rows: {overflow: 'hidden'},
  listWithoutHero: {marginTop: ROW_TOP_GAP},
  // Just above the top of the rows, clipped, ready for Up.
  rowAbove: {position: 'absolute', left: 0, right: 0, bottom: '100%'},
  // On the screen's bottom edge; under the hero it is out of sight.
  // Its empty bottom padding hangs past the edge: the cards end on it.
  rowBelow: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: -ROW_PAD_BOTTOM,
  },
});
