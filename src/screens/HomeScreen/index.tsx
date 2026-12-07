import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
} from 'react';
import {StyleSheet, View} from 'react-native';
import {useTVEventHandler} from '@amazon-devices/react-native-kepler';
import {FlashList, FlashListRef, ListRenderItem} from '@shopify/flash-list';
import {LoadingOrError} from '../../components/LoadingOrError';
import {NOTICE_ENABLED} from '../../config/app';
import {nullNoticeProvider} from '../../features/stageNotice/nullProvider';
import {useStageNotice} from '../../features/stageNotice/useStageNotice';
import {normalizeKeyEvent} from '../../hooks/useRemoteInput';
import {getLocale, t} from '../../i18n';
import {ShellContext} from '../../navigation/AppShell';
import {audioIdleGate} from '../../services/audioIdleGate';
import type {JellyfinLibrary, JellyfinMediaItem} from '../../services/jellyfin';
import type {LiveTvChannel} from '../../services/jellyfin/liveTv';
import {trace} from '../../services/logging/trace';
import {
  defaultUserPreferences,
  HomeRowId,
  ServerProfile,
  UserPreferences,
} from '../../services/storage';
import {accentHex, colors} from '../../theme';
import {HomePosition, launchFocus, verticalTarget} from './focus';
import type {CardFocusTarget} from './HomeCard';
import {HomeRow} from './HomeRow';
import {HomeStage, HomeStageHandle} from './HomeStage';
import type {HomeRowModel} from './rows';
import {useHomeContent} from './useHomeContent';

interface HomeScreenProps {
  serverProfile: ServerProfile | null;
  libraries?: JellyfinLibrary[];
  /** False while the server's library list is still loading. */
  librariesReady?: boolean;
  hasLiveTv?: boolean;
  preferences?: UserPreferences;
  onPlayItem?: (item: JellyfinMediaItem) => void;
  onOpenItem?: (item: JellyfinMediaItem) => void;
  onPlayChannel?: (channel: LiveTvChannel, channels: LiveTvChannel[]) => void;
  registerBack?: (handler: () => boolean) => () => void;
}

interface FocusedCard {
  rowId: HomeRowId;
  itemId: string;
}

const NO_LIBRARIES: JellyfinLibrary[] = [];
const keyExtractor = (row: HomeRowModel) => row.id;

export const HomeScreen = ({
  serverProfile,
  libraries = NO_LIBRARIES,
  librariesReady = true,
  hasLiveTv = false,
  preferences = defaultUserPreferences,
  onPlayItem,
  onPlayChannel,
  onOpenItem,
  registerBack,
}: HomeScreenProps) => {
  const {focusRail, registerContentReturn, layout} = useContext(ShellContext);
  const {rows, programs, nextUpIds, launchReady, isLoading, error, retry} =
    useHomeContent(
      serverProfile,
      preferences.homeRows,
      libraries,
      hasLiveTv,
      getLocale(),
      preferences.hiddenRailLibraryIds,
      librariesReady,
    );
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
  const stage = useRef<HomeStageHandle>(null);
  const list = useRef<FlashListRef<HomeRowModel>>(null);
  const targets = useRef(new Map<HomeRowId, Map<string, CardFocusTarget>>());
  const rowScrolls = useRef(new Map<HomeRowId, (column: number) => void>());
  const focused = useRef<FocusedCard | null>(null);
  const anchoredRow = useRef(-1);
  const contentFocused = useRef(false);
  const remembered = useRef(new Map<HomeRowId, number>());
  const pending = useRef<(FocusedCard & {column: number}) | null>(null);
  const launched = useRef<ServerProfile | null>(null);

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

  const scrollToRow = useCallback((index: number) => {
    // The list begins immediately below the fixed stage, so its top is the anchor.
    list.current?.scrollToIndex({index, animated: false, viewPosition: 0});
    anchoredRow.current = index;
  }, []);

  useEffect(() => {
    const current = focused.current;
    if (!current) return;
    const index = rows.findIndex(({id}) => id === current.rowId);
    const row = rows[index];
    const column = row?.items.findIndex(({id}) => id === current.itemId) ?? -1;
    if (!row || column < 0) return;
    stage.current?.show(row, column);
    // A late row or a programme refresh can change the list while the user
    // stays on the same card. Keep that card's row on the stage anchor.
    if (index !== anchoredRow.current) scrollToRow(index);
  }, [rows, scrollToRow]);

  const requestFocus = useCallback(
    ({row: index, col}: HomePosition) => {
      const row = rows[index];
      const item = row?.items[col];
      if (!item) {
        return;
      }
      pending.current = {rowId: row.id, itemId: item.id, column: col};
      if (focused.current?.rowId !== row.id) {
        scrollToRow(index);
      }
      if (!targets.current.get(row.id)?.has(item.id)) {
        rowScrolls.current.get(row.id)?.(col);
      }
      requestAnimationFrame(requestPendingFocus);
    },
    [requestPendingFocus, rows, scrollToRow],
  );

  const returnToContent = useCallback(() => {
    const previous = focused.current;
    const index = rows.findIndex((row) => row.id === previous?.rowId);
    const col =
      rows[index]?.items.findIndex(({id}) => previous?.itemId === id) ?? -1;
    if (index >= 0 && col >= 0) {
      requestFocus({row: index, col});
    } else {
      const first = launchFocus(rows);
      if (first !== 'rail') {
        requestFocus(first);
      }
    }
  }, [requestFocus, rows]);

  useEffect(
    () => registerContentReturn(returnToContent),
    [registerContentReturn, returnToContent],
  );
  useEffect(() => notifyLeaveHome, [notifyLeaveHome]);

  const first = launchFocus(rows);
  useEffect(() => {
    if (!serverProfile || !launchReady || launched.current === serverProfile) {
      return;
    }
    launched.current = serverProfile;
    const initial = launchFocus(rows);
    if (initial === 'rail') {
      if (!error) {
        focusRail();
      }
      return;
    }
    stage.current?.show(rows[initial.row], initial.col);
    if (!contentFocused.current) {
      requestFocus(initial);
    }
  }, [error, focusRail, launchReady, requestFocus, rows, serverProfile]);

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
      if (
        previous &&
        (previous.rowId !== row.id || previous.itemId !== item.id)
      ) {
        notifyFocusMove();
      }
      if (previous?.rowId !== row.id) {
        const index = rows.findIndex(({id}) => id === row.id);
        if (index >= 0) {
          scrollToRow(index);
        }
      }
      stage.current?.show(row, column);
    },
    [notifyFocusMove, rows, scrollToRow],
  );

  const handleCardBlur = useCallback((rowId: HomeRowId, itemId: string) => {
    if (focused.current?.rowId === rowId && focused.current.itemId === itemId) {
      contentFocused.current = false;
    }
  }, []);

  const handleBack = useCallback(() => {
    const initial = launchFocus(rows);
    if (
      !contentFocused.current ||
      initial === 'rail' ||
      rows[initial.row]?.id === focused.current?.rowId
    ) {
      return false;
    }
    requestFocus(initial);
    return true;
  }, [requestFocus, rows]);
  useEffect(() => registerBack?.(handleBack), [handleBack, registerBack]);

  const openItem = useCallback(
    (item: JellyfinMediaItem) => onOpenItem?.(item),
    [onOpenItem],
  );
  useTVEventHandler((event) => {
    if (
      event.eventKeyAction === 1 ||
      event.eventType?.endsWith('_up') ||
      !contentFocused.current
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
    if (action === 'left' && col === 0 && layout === 'left_rail') {
      notifyFocusMove();
      focusRail();
    } else if (action === 'up' && rowIndex === 0 && layout === 'top_bar') {
      notifyFocusMove();
      focusRail();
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
    } else if (
      action === 'menu' &&
      row.id === 'continue' &&
      !audioIdleGate.consumeInput()
    ) {
      openItem(row.items[col]);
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
      } else if (row.id === 'continue') {
        onPlayItem?.(item);
      } else {
        openItem(item);
      }
    },
    [byChannelId, onPlayChannel, onPlayItem, openItem, programs],
  );

  const renderRow: ListRenderItem<HomeRowModel> = ({item, index}) => (
    <HomeRow
      row={item}
      preferredItemId={
        launchReady && first !== 'rail' && first.row === index
          ? item.items[first.col]?.id
          : undefined
      }
      accent={accent}
      nextUpIds={nextUpIds}
      spoiler={preferences.spoilerProtection}
      onCardFocus={handleCardFocus}
      onCardBlur={handleCardBlur}
      onActivate={activate}
      onOpenItem={openItem}
      registerCard={registerCard}
      registerRow={registerRow}
      onNow={item.id === 'onNow' ? byChannelId : undefined}
    />
  );
  const reportDrawn = useCallback(() => trace('home.fullyDrawn'), []);

  return (
    <View style={styles.screen} testID="home-screen">
      <HomeStage
        ref={stage}
        header={preferences.homeHeaderStyle}
        nextUpIds={nextUpIds}
        badges={preferences.showTechnicalBadges}
        spoiler={preferences.spoilerProtection}
        accent={accent}
        notice={notice}
        onFullyDrawn={reportDrawn}
      />
      <FlashList
        ref={list}
        data={rows}
        renderItem={renderRow}
        keyExtractor={keyExtractor}
        drawDistance={340}
        showsVerticalScrollIndicator={false}
        maintainVisibleContentPosition={{disabled: true}}
        ListEmptyComponent={
          <LoadingOrError
            emptyText={t('home.noLibraries')}
            errorText={error}
            hasTVPreferredFocus={Boolean(error)}
            isEmpty={!isLoading && !error}
            isLoading={isLoading}
            loadingText={t('app.loading')}
            onRetry={retry}
            testID="home-libraries"
          />
        }
      />
    </View>
  );
};

const styles = StyleSheet.create({
  screen: {flex: 1, backgroundColor: colors.surface.screen},
});
