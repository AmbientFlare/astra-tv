/** Native guide grid with a small React Native data and recording adapter. */
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {StyleSheet, View} from 'react-native';
import {AstraGuideGrid} from '@astra/home-native';
import type {
  AstraGuideGridHandle,
  GuideGridCell,
  GuideGridChannel,
  GuideGridExitDirection,
  GuideGridProgramEvent,
  GuideGridRangeEvent,
  GuideGridTimeLabel,
} from '@astra/home-native';
import {
  cancelRecording,
  cancelSeriesRecording,
  formatClockTime,
  getGuidePrograms,
  getProgram,
  LiveTvChannel,
  LiveTvProgram,
  LiveTvSession,
  recordProgram,
} from '../../services/jellyfin/liveTv';
import {t} from '../../i18n';
import {colors} from '../../theme';
import {GuidePreview} from './GuidePreview';
import {RecordAction, RecordPanel} from './RecordPanel';
import {
  buildGuideCells,
  GUIDE_CHANNEL_PAGE,
  GUIDE_WINDOW_MS,
  GuideCell,
  GuideRange,
} from './guideWindow';

interface Props {
  /** Whether selecting a programme that has not started offers to record it. */
  canRecord?: boolean;
  channels: LiveTvChannel[];
  totalChannels?: number;
  hasTVPreferredFocus?: boolean;
  /** The channel to start on, such as the one last watched. */
  initialChannelId?: string;
  now: number;
  /** Asks the screen for its next channel page when the requested range needs it. */
  onNeedMore: () => void;
  onSelectChannel: (channel: LiveTvChannel) => void;
  session: LiveTvSession;
  headerFocusRef?: React.RefObject<any>;
}

const GUIDE_HORIZON_MS = 24 * 60 * 60 * 1000;
const GUIDE_REQUEST_BLOCK_MS = 6 * 60 * 60 * 1000;
const ROW_PREFETCH = 4;
const MAX_CHANNEL_WINDOW = GUIDE_CHANNEL_PAGE + 2 * ROW_PREFETCH;
const MAX_TIME_WINDOW_MS = 2 * GUIDE_REQUEST_BLOCK_MS;
const KEEP_ROWS = 60;
const RETRY_DELAYS_MS = [4000, 15000];
const GIVEN_UP_RETRY_MS = 60000;
const PREVIEW_DEBOUNCE_MS = 120;

type BlockState =
  | {status: 'loading'; attempts: number}
  | {status: 'done'}
  | {status: 'retrying' | 'givenUp'; attempts: number; retryAt: number};

interface PreviewState {
  channel: LiveTvChannel | null;
  program: LiveTvProgram | null;
  loading: boolean;
}

const blockKey = (channelId: string, blockStart: number) =>
  `${channelId}:${blockStart}`;

const channelOfBlock = (key: string) => key.slice(0, key.lastIndexOf(':'));

const mergePrograms = (
  existing: LiveTvProgram[] | undefined,
  incoming: LiveTvProgram[],
) => {
  const byId = new Map(
    (existing ?? []).map((program) => [program.id, program]),
  );
  incoming.forEach((program) => byId.set(program.id, program));
  return [...byId.values()].sort(
    (left, right) => left.startTime - right.startTime,
  );
};

const initialRange = (
  channels: LiveTvChannel[],
  totalChannels: number,
  initialChannelId: string | undefined,
  start: number,
  end: number,
): GuideRange => {
  const selectedIndex = Math.max(
    0,
    channels.findIndex((channel) => channel.id === initialChannelId),
  );
  return {
    channelStart: 0,
    channelEnd: Math.min(
      totalChannels,
      Math.max(GUIDE_CHANNEL_PAGE, selectedIndex + 1),
    ),
    timeStart: start,
    timeEnd: Math.min(end, start + GUIDE_WINDOW_MS),
  };
};

export const LiveTvGuide = ({
  canRecord = false,
  channels,
  totalChannels = channels.length,
  hasTVPreferredFocus,
  initialChannelId,
  now,
  onNeedMore,
  onSelectChannel,
  session,
  headerFocusRef,
}: Props) => {
  const guideStart = Math.floor(now / (30 * 60 * 1000)) * (30 * 60 * 1000);
  const guideEnd = guideStart + GUIDE_HORIZON_MS;
  const [programs, setPrograms] = useState<Record<string, LiveTvProgram[]>>({});
  const [range, setRange] = useState<GuideRange>(() =>
    initialRange(
      channels,
      totalChannels,
      initialChannelId,
      guideStart,
      guideEnd,
    ),
  );
  const rangeRef = useRef(range);
  rangeRef.current = range;
  const [focusedChannelIndex, setFocusedChannelIndex] = useState(() =>
    Math.max(
      0,
      channels.findIndex(({id}) => id === initialChannelId),
    ),
  );
  const [preview, setPreview] = useState<PreviewState>({
    channel: null,
    program: null,
    loading: false,
  });
  const [recordTarget, setRecordTarget] = useState<{
    channel: LiveTvChannel;
    program: LiveTvProgram;
  } | null>(null);
  const [refreshCount, setRefreshCount] = useState(0);
  const blocks = useRef(new Map<string, BlockState>());
  const retryTimers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const mounted = useRef(true);
  const gridRef = useRef<AstraGuideGridHandle | null>(null);
  const previewTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cellMapRef = useRef(new Map<string, GuideCell>());
  const programsRef = useRef(programs);
  const channelsRef = useRef(channels);
  programsRef.current = programs;
  channelsRef.current = channels;

  useEffect(() => {
    mounted.current = true;
    const timers = retryTimers.current;
    return () => {
      mounted.current = false;
      timers.forEach(clearTimeout);
      timers.clear();
      if (previewTimer.current) clearTimeout(previewTimer.current);
    };
  }, []);

  // A new filter resets channel and time bounds. A half-hour tick advances the
  // start of the valid grid, while preserving any range already loaded ahead.
  const firstChannelId = channels[0]?.id;
  const listStart = useRef(firstChannelId);
  useEffect(() => {
    if (listStart.current !== firstChannelId) {
      listStart.current = firstChannelId;
      blocks.current.clear();
      setPrograms({});
      setRange(
        initialRange(
          channels,
          totalChannels,
          initialChannelId,
          guideStart,
          guideEnd,
        ),
      );
      setFocusedChannelIndex(
        Math.max(
          0,
          channels.findIndex(({id}) => id === initialChannelId),
        ),
      );
      return;
    }
    setRange((current) => ({
      ...current,
      timeStart: guideStart,
      timeEnd: Math.max(
        guideStart,
        Math.min(
          guideEnd,
          Math.max(current.timeEnd, guideStart + GUIDE_WINDOW_MS),
        ),
      ),
    }));
  }, [
    channels,
    firstChannelId,
    guideEnd,
    guideStart,
    initialChannelId,
    totalChannels,
  ]);

  // Keep requesting channel pages up to the native grid's requested range.
  useEffect(() => {
    if (range.channelEnd > channels.length && channels.length < totalChannels) {
      onNeedMore();
    }
  }, [channels.length, onNeedMore, range.channelEnd, totalChannels]);

  const timeBlocks = useMemo(() => {
    const starts: number[] = [];
    for (
      let start =
        Math.floor(range.timeStart / GUIDE_REQUEST_BLOCK_MS) *
        GUIDE_REQUEST_BLOCK_MS;
      start < range.timeEnd;
      start += GUIDE_REQUEST_BLOCK_MS
    )
      starts.push(start);
    return starts;
  }, [range.timeEnd, range.timeStart]);

  // Fetch channel/time blocks on demand. Retry intervals, per-block cache, and
  // off-screen eviction retain the old screen's bounded loading behavior.
  useEffect(() => {
    const rows = channels.slice(
      range.channelStart,
      Math.min(channels.length, range.channelEnd),
    );
    const due = (id: string, blockStart: number) => {
      const state = blocks.current.get(blockKey(id, blockStart));
      return (
        !state ||
        ((state.status === 'retrying' || state.status === 'givenUp') &&
          Date.now() >= state.retryAt)
      );
    };

    timeBlocks.forEach((blockStart) => {
      const ids = rows.map(({id}) => id).filter((id) => due(id, blockStart));
      for (let offset = 0; offset < ids.length; offset += GUIDE_CHANNEL_PAGE) {
        const batch = ids.slice(offset, offset + GUIDE_CHANNEL_PAGE);
        const loading: BlockState = {
          status: 'loading',
          attempts: Math.max(
            ...batch.map((id) => {
              const current = blocks.current.get(blockKey(id, blockStart));
              return current && 'attempts' in current ? current.attempts : 0;
            }),
          ),
        };
        batch.forEach((id) =>
          blocks.current.set(blockKey(id, blockStart), loading),
        );
        const settle = (state: BlockState) =>
          batch.forEach((id) => {
            if (blocks.current.get(blockKey(id, blockStart)) === loading) {
              blocks.current.set(blockKey(id, blockStart), state);
            }
          });
        const requestStart = Math.max(guideStart, blockStart);
        const requestEnd = Math.min(
          guideEnd,
          blockStart + GUIDE_REQUEST_BLOCK_MS,
        );
        getGuidePrograms(session, batch, requestStart, requestEnd)
          .then((result) => {
            if (!mounted.current) return;
            const wanted = batch.filter(
              (id) => blocks.current.get(blockKey(id, blockStart)) === loading,
            );
            settle({status: 'done'});
            setPrograms((existing) => {
              const next = {...existing};
              wanted.forEach((id) => {
                next[id] = mergePrograms(existing[id], result[id] ?? []);
              });
              return next;
            });
          })
          .catch((error) => {
            console.warn('[Astra] Unable to load the guide:', error);
            if (!mounted.current) return;
            const attempts = loading.attempts + 1;
            const delay = RETRY_DELAYS_MS[attempts - 1];
            if (delay === undefined) {
              settle({
                status: 'givenUp',
                attempts,
                retryAt: Date.now() + GIVEN_UP_RETRY_MS,
              });
            } else {
              settle({
                status: 'retrying',
                attempts,
                retryAt: Date.now() + delay,
              });
              const timer = setTimeout(() => {
                retryTimers.current.delete(timer);
                setRefreshCount((count) => count + 1);
              }, delay);
              retryTimers.current.add(timer);
            }
          })
          .finally(() => {
            if (mounted.current) setRefreshCount((count) => count + 1);
          });
      }
    });
  }, [
    channels,
    guideEnd,
    guideStart,
    range.channelEnd,
    range.channelStart,
    refreshCount,
    session,
    timeBlocks,
  ]);

  useEffect(() => {
    const keep = new Set(
      channels
        .slice(
          Math.max(0, range.channelStart - KEEP_ROWS),
          Math.min(channels.length, range.channelEnd + KEEP_ROWS),
        )
        .map(({id}) => id),
    );
    const keepTimeStart = Math.max(
      guideStart,
      range.timeStart - GUIDE_REQUEST_BLOCK_MS,
    );
    const keepTimeEnd = Math.min(
      guideEnd,
      range.timeEnd + GUIDE_REQUEST_BLOCK_MS,
    );
    blocks.current.forEach((_state, key) => {
      const split = key.lastIndexOf(':');
      const blockStart = Number(key.slice(split + 1));
      const blockEnd = blockStart + GUIDE_REQUEST_BLOCK_MS;
      if (
        !keep.has(channelOfBlock(key)) ||
        blockEnd <= keepTimeStart ||
        blockStart >= keepTimeEnd
      ) {
        blocks.current.delete(key);
      }
    });
    setPrograms((existing) => {
      let changed = false;
      const next: Record<string, LiveTvProgram[]> = {};
      Object.entries(existing).forEach(([id, items]) => {
        if (!keep.has(id)) {
          changed = true;
          return;
        }
        const retained = items.filter(
          (program) =>
            program.endTime > keepTimeStart && program.startTime < keepTimeEnd,
        );
        if (retained.length !== items.length) changed = true;
        if (retained.length) next[id] = retained;
      });
      return changed ? next : existing;
    });
  }, [
    channels,
    guideEnd,
    guideStart,
    range.channelEnd,
    range.channelStart,
    range.timeEnd,
    range.timeStart,
  ]);

  const cellsByChannel = useMemo(() => {
    const result: Record<string, GuideCell[]> = {};
    for (const channel of channels.slice(
      range.channelStart,
      Math.min(range.channelEnd, channels.length),
    )) {
      for (const blockStart of timeBlocks) {
        const status = blocks.current.get(
          blockKey(channel.id, blockStart),
        )?.status;
        if (status !== 'done' && status !== 'givenUp') continue;
        const start = Math.max(guideStart, blockStart);
        const end = Math.min(guideEnd, blockStart + GUIDE_REQUEST_BLOCK_MS);
        if (end <= start) continue;
        const built = buildGuideCells(
          [channel.id],
          {[channel.id]: programs[channel.id] ?? []},
          start,
          end,
        )[channel.id];
        (result[channel.id] ??= []).push(...built);
      }
    }
    return result;
  }, [
    channels,
    guideEnd,
    guideStart,
    programs,
    range.channelEnd,
    range.channelStart,
    refreshCount,
    timeBlocks,
  ]);

  const gridChannels: GuideGridChannel[] = useMemo(
    () =>
      channels.map((channel) => ({
        id: channel.id,
        number: channel.number,
        name: channel.name,
        logoUrl: channel.imageUrl,
      })),
    [channels],
  );
  const gridCells: GuideGridCell[] = useMemo(() => {
    const result = Object.values(cellsByChannel).flat();
    const map = new Map<string, GuideCell>();
    for (const cells of Object.values(cellsByChannel))
      cells.forEach((cell) => map.set(cell.id, cell));
    cellMapRef.current = map;
    return result.map(({id, channelId, start, end, title, isGap}) => ({
      id,
      channelId,
      start,
      end,
      title: isGap ? t('liveTv.noGuide') : title,
      isGap,
    }));
  }, [cellsByChannel]);
  const timeLabels: GuideGridTimeLabel[] = useMemo(() => {
    const labels: GuideGridTimeLabel[] = [];
    for (let time = guideStart; time < guideEnd; time += 30 * 60 * 1000) {
      labels.push({time, label: formatClockTime(time)});
    }
    return labels;
  }, [guideEnd, guideStart]);
  const cellPrograms = useMemo(() => {
    const map = new Map<string, LiveTvProgram>();
    Object.values(programs)
      .flat()
      .forEach((program) => map.set(program.id, program));
    return map;
  }, [programs]);

  const handleNeedRange = useCallback(
    (need: GuideGridRangeEvent) => {
      const current = rangeRef.current;
      const requestedChannelStart = Math.max(0, need.channelStart);
      const requestedChannelEnd = Math.min(totalChannels, need.channelEnd);
      const requestedTimeStart = Math.max(guideStart, need.timeStart);
      const requestedTimeEnd = Math.min(guideEnd, need.timeEnd);

      let channelStart = current.channelStart;
      let channelEnd = current.channelEnd;
      if (
        requestedChannelStart < current.channelStart ||
        requestedChannelEnd > current.channelEnd
      ) {
        // Native requests the visible rows and two rows on either side. Keep
        // four more rows around it without accumulating previously scanned rows.
        channelStart = Math.max(0, requestedChannelStart - ROW_PREFETCH);
        channelEnd = Math.min(
          totalChannels,
          Math.max(
            requestedChannelEnd + ROW_PREFETCH,
            channelStart + GUIDE_CHANNEL_PAGE,
          ),
        );
        if (channelEnd - channelStart > MAX_CHANNEL_WINDOW) {
          const center = (requestedChannelStart + requestedChannelEnd) / 2;
          channelStart = Math.max(
            0,
            Math.min(
              totalChannels - MAX_CHANNEL_WINDOW,
              Math.floor(center - MAX_CHANNEL_WINDOW / 2),
            ),
          );
          channelEnd = Math.min(
            totalChannels,
            channelStart + MAX_CHANNEL_WINDOW,
          );
        }
      }

      let timeStart = current.timeStart;
      let timeEnd = current.timeEnd;
      if (
        requestedTimeStart < current.timeStart ||
        requestedTimeEnd > current.timeEnd
      ) {
        // Snap to 6-hour blocks for request reuse; the adjacent block remains
        // cached so a short backtrack does not fetch it again.
        timeStart = Math.max(
          guideStart,
          Math.floor(requestedTimeStart / GUIDE_REQUEST_BLOCK_MS) *
            GUIDE_REQUEST_BLOCK_MS,
        );
        timeEnd = Math.min(
          guideEnd,
          Math.max(
            timeStart + GUIDE_REQUEST_BLOCK_MS,
            Math.ceil(requestedTimeEnd / GUIDE_REQUEST_BLOCK_MS) *
              GUIDE_REQUEST_BLOCK_MS,
          ),
        );
        if (timeEnd - timeStart > MAX_TIME_WINDOW_MS) {
          const center = (requestedTimeStart + requestedTimeEnd) / 2;
          const centeredStart =
            Math.floor(
              (center - MAX_TIME_WINDOW_MS / 2) / GUIDE_REQUEST_BLOCK_MS,
            ) * GUIDE_REQUEST_BLOCK_MS;
          timeStart = Math.max(
            guideStart,
            Math.min(guideEnd - MAX_TIME_WINDOW_MS, centeredStart),
          );
          timeEnd = Math.min(guideEnd, timeStart + MAX_TIME_WINDOW_MS);
        }
      }

      const next = {channelStart, channelEnd, timeStart, timeEnd};
      if (
        next.channelStart !== current.channelStart ||
        next.channelEnd !== current.channelEnd ||
        next.timeStart !== current.timeStart ||
        next.timeEnd !== current.timeEnd
      ) {
        rangeRef.current = next;
        setRange(next);
      }

      // Page before the viewport reaches the last channel. loadMore guards
      // duplicate calls while its request is in flight.
      if (
        requestedChannelEnd >= channels.length - ROW_PREFETCH &&
        channels.length < totalChannels
      ) {
        onNeedMore();
      }
    },
    [channels.length, guideEnd, guideStart, onNeedMore, totalChannels],
  );

  const updatePreview = useCallback((event: GuideGridProgramEvent) => {
    setFocusedChannelIndex(event.channelIndex);
    if (previewTimer.current) clearTimeout(previewTimer.current);
    const channel = channelsRef.current[event.channelIndex];
    const cell = cellMapRef.current.get(event.cellId);
    if (!channel) return;
    const blockStart =
      Math.floor(event.time / GUIDE_REQUEST_BLOCK_MS) * GUIDE_REQUEST_BLOCK_MS;
    const state = blocks.current.get(blockKey(channel.id, blockStart));
    setPreview({
      channel,
      program: null,
      loading:
        !state || state.status === 'loading' || state.status === 'retrying',
    });
    previewTimer.current = setTimeout(() => {
      const focusedCell = cellMapRef.current.get(event.cellId) ?? cell;
      const program = focusedCell?.programId
        ? cellProgramsForCurrent(focusedCell, programsRef.current)
        : undefined;
      setPreview({channel, program: program ?? null, loading: false});
      previewTimer.current = null;
    }, PREVIEW_DEBOUNCE_MS);
  }, []);

  const selectProgram = useCallback(
    (event: GuideGridProgramEvent) => {
      const channel = channelsRef.current[event.channelIndex];
      const cell = cellMapRef.current.get(event.cellId);
      if (!channel || !cell || cell.isGap || !cell.programId) return;
      const program = cellPrograms.get(cell.programId);
      if (!program) return;
      if (program.startTime <= now && now < program.endTime) {
        onSelectChannel(channel);
      } else if (canRecord && program.startTime > now) {
        setRecordTarget({channel, program});
      }
    },
    [canRecord, cellPrograms, now, onSelectChannel],
  );

  const exitGrid = useCallback(
    (_direction: GuideGridExitDirection) => {
      headerFocusRef?.current?.requestTVFocus?.();
    },
    [headerFocusRef],
  );

  const closeRecordPanel = useCallback(() => {
    setRecordTarget(null);
    setTimeout(() => gridRef.current?.focus(), 120);
  }, []);

  const runRecordAction = useCallback(
    async (action: RecordAction) => {
      if (!recordTarget) return;
      const {channel, program} = recordTarget;
      if (action === 'watch') {
        setRecordTarget(null);
        onSelectChannel(channel);
        return;
      }
      if (action === 'record' || action === 'recordSeries') {
        await recordProgram(session, program.id, action === 'recordSeries');
      } else if (action === 'cancel' && program.timerId) {
        await cancelRecording(session, program.timerId);
      } else if (action === 'cancelSeries' && program.seriesTimerId) {
        await cancelSeriesRecording(session, program.seriesTimerId);
      }
      const updated = await getProgram(session, program.id).catch(
        () => undefined,
      );
      if (updated) {
        setPrograms((existing) =>
          existing[channel.id]
            ? {
                ...existing,
                [channel.id]: mergePrograms(existing[channel.id], [updated]),
              }
            : existing,
        );
      }
      blocks.current.clear();
      setRefreshCount((count) => count + 1);
      closeRecordPanel();
    },
    [closeRecordPanel, onSelectChannel, recordTarget, session],
  );

  return (
    <View style={styles.root} testID="livetv-guide-screen">
      <GuidePreview
        channel={preview.channel}
        program={preview.program}
        now={now}
        accent={colors.fill.accent}
        loading={preview.loading}
      />
      <AstraGuideGrid
        ref={gridRef}
        channels={gridChannels}
        cells={gridCells}
        timeLabels={timeLabels}
        windowStart={guideStart}
        windowEnd={guideEnd}
        now={now}
        accent={colors.fill.accent}
        initialChannelId={initialChannelId}
        hasTVPreferredFocus={hasTVPreferredFocus}
        onFocusProgram={updatePreview}
        onSelectProgram={selectProgram}
        onNeedRange={handleNeedRange}
        onExit={exitGrid}
        style={styles.grid}
      />
      {recordTarget ? (
        <RecordPanel
          channel={recordTarget.channel}
          onAction={runRecordAction}
          onClose={closeRecordPanel}
          program={recordTarget.program}
        />
      ) : null}
    </View>
  );
};

const cellProgramsForCurrent = (
  cell: GuideCell,
  current: Record<string, LiveTvProgram[]>,
) => current[cell.channelId]?.find((program) => program.id === cell.programId);

const styles = StyleSheet.create({
  root: {flex: 1},
  grid: {flex: 1},
});
