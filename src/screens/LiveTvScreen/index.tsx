/**
 * Live TV: every channel the server's tuners provide, either as a list with
 * what is on now and next, or as a guide grid.
 *
 * Jellyfin exposes Live TV as a "livetv" view in the library list, but it is
 * not a folder of items; browsing it like one shows nothing playable. This
 * screen reads the /LiveTv endpoints instead.
 */
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {ActivityIndicator, StyleSheet, Text, View} from 'react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {FocusableItem} from '../../components/FocusableItem';
import {
  canManageRecordings,
  formatClockTime,
  getAvailableLiveTvFilters,
  getLiveTvChannels,
  getNextPrograms,
  getOnNowPrograms,
  LiveTvChannel,
  LiveTvFilter,
  LiveTvProgram,
  LiveTvSession,
  OnNowProgram,
} from '../../services/jellyfin/liveTv';
import {ServerProfile} from '../../services/storage';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import {RecordingsView} from './RecordingsView';
import {MessageKey, t, tn} from '../../i18n';
import {LiveTvGuide} from './LiveTvGuide';
import {colors} from '../../theme';
import {OnNowGrid} from './OnNowGrid';
import {orderOnNow} from './onNow';

interface Props {
  onBack: () => void;
  /** The channel, and the list it was picked from for channel up/down. */
  onSelectChannel?: (channel: LiveTvChannel, channels: LiveTvChannel[]) => void;
  onPlayRecording?: (item: JellyfinMediaItem) => void;
  serverProfile: ServerProfile;
}

const FILTER_LABELS: Record<LiveTvFilter, MessageKey> = {
  all: 'liveTv.filter.all',
  favorites: 'liveTv.filter.favorites',
  kids: 'liveTv.filter.kids',
  movies: 'liveTv.filter.movies',
  news: 'liveTv.filter.news',
  series: 'liveTv.filter.series',
  sports: 'liveTv.filter.sports',
};

// Often enough for the progress bars and for a finished programme to give
// way to the next one, rarely enough to cost nothing.
const CLOCK_TICK_MS = 30_000;

// The live player's banner uses it too, so it lives with the service.
export {formatClockTime};

type LiveTvView = 'onNow' | 'guide' | 'recordings';

// Playing a channel leaves this screen, so coming back mounts it fresh. These
// bring the viewer back to the view and channel they left from.
let rememberedView: LiveTvView = 'onNow';
let rememberedChannelId: string | undefined;

/**
 * What to show as on now. The channel list is fetched once, so a programme
 * that has since ended gives way to the next one rather than sitting there
 * stale.
 */
export const nowAndNext = (
  channel: LiveTvChannel,
  now: number,
): {current?: LiveTvProgram; next?: LiveTvProgram} => {
  const {current, next} = channel;

  if (current && current.endTime <= now && next && next.startTime <= now) {
    return {current: next, next: undefined};
  }

  return {current, next};
};

export const LiveTvScreen = ({
  onBack,
  onPlayRecording,
  onSelectChannel,
  serverProfile,
}: Props) => {
  const [filter, setFilter] = useState<LiveTvFilter>('all');
  const [view, setView] = useState<LiveTvView>(rememberedView);
  // The guide takes focus when it is opened or returned to, but not when a
  // filter changes under it; focus stays on the filter then, as in the list.
  const guideTakesFocus = useRef(view === 'guide');
  const guideHeaderRef = useRef<any>(null);
  const [filters, setFilters] = useState<LiveTvFilter[]>(['all']);
  const [channels, setChannels] = useState<LiveTvChannel[]>([]);
  const [onNowFailed, setOnNowFailed] = useState(false);
  const [recommended, setOnNowPrograms] = useState<OnNowProgram[]>([]);
  const [nextPrograms, setNextPrograms] = useState<
    Record<string, LiveTvProgram>
  >({});
  const [totalCount, setTotalCount] = useState(0);
  const [isLoading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [canRecord, setCanRecord] = useState(false);
  const [onNowLoading, setOnNowLoading] = useState(false);

  // Guards against overlapping page requests and against a late response
  // from a filter the user has already left.
  const requestToken = useRef(0);
  const loadingMore = useRef(false);

  const session: LiveTvSession = useMemo(
    () => ({
      accessToken: serverProfile.accessToken,
      serverUrl: serverProfile.serverUrl,
      userId: serverProfile.userId,
    }),
    [serverProfile],
  );

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), CLOCK_TICK_MS);

    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;

    canManageRecordings(session)
      .then((allowed) => {
        if (active) {
          setCanRecord(allowed);
        }
      })
      .catch(() => {
        // Without it, the guide only tunes, as before.
      });

    getAvailableLiveTvFilters(session)
      .then((available) => {
        if (active) {
          setFilters(available);
        }
      })
      .catch(() => {
        // Without the counts, All is still there.
      });

    return () => {
      active = false;
    };
  }, [session]);

  useEffect(() => {
    let active = true;
    setOnNowLoading(true);
    setOnNowFailed(false);
    setOnNowPrograms([]);
    getOnNowPrograms(session)
      .then((programs) => {
        if (active) setOnNowPrograms(orderOnNow(programs));
      })
      .catch(() => {
        if (active) setOnNowFailed(true);
      })
      .finally(() => {
        if (active) setOnNowLoading(false);
      });
    return () => {
      active = false;
    };
  }, [session]);

  // The next programme is a second, cheaper request per page. If it fails
  // the list still shows what is on now.
  const loadNextPrograms = useCallback(
    async (page: LiveTvChannel[], token: number) => {
      try {
        const next = await getNextPrograms(
          session,
          page.map((channel) => channel.id),
        );

        if (token === requestToken.current) {
          setNextPrograms((existing) => ({...existing, ...next}));
        }
      } catch {
        // Now-playing is enough to pick a channel.
      }
    },
    [session],
  );

  useEffect(() => {
    let active = true;
    const token = (requestToken.current += 1);

    const load = async () => {
      setLoading(true);
      setErrorText(null);
      setChannels([]);
      setTotalCount(0);

      try {
        const page = await getLiveTvChannels(session, {filter});

        if (!active || token !== requestToken.current) {
          return;
        }

        setChannels(page.items);
        setTotalCount(page.totalCount);
        loadNextPrograms(page.items, token);
      } catch (error) {
        if (active && token === requestToken.current) {
          setErrorText(
            error instanceof Error ? error.message : t('liveTv.loadFailed'),
          );
        }
      } finally {
        if (active && token === requestToken.current) {
          setLoading(false);
        }
      }
    };

    load();

    return () => {
      active = false;
    };
  }, [filter, loadNextPrograms, session]);

  const loadMore = useCallback(async () => {
    if (loadingMore.current || channels.length >= totalCount || isLoading) {
      return;
    }

    loadingMore.current = true;
    const token = requestToken.current;

    try {
      const page = await getLiveTvChannels(session, {
        filter,
        startIndex: channels.length,
      });

      // Drop the result if the filter changed while it was in flight.
      if (token !== requestToken.current) {
        return;
      }

      setChannels((existing) => {
        const seen = new Set(existing.map((channel) => channel.id));
        return [
          ...existing,
          ...page.items.filter((channel) => !seen.has(channel.id)),
        ];
      });
      setTotalCount(page.totalCount);
      loadNextPrograms(page.items, token);
    } catch {
      // A failed page is not fatal; the user can scroll again to retry.
    } finally {
      loadingMore.current = false;
    }
  }, [
    channels.length,
    filter,
    isLoading,
    loadNextPrograms,
    session,
    totalCount,
  ]);

  const withNext = useCallback(
    (channel: LiveTvChannel) => ({
      ...channel,
      next: channel.next ?? nextPrograms[channel.id],
    }),
    [nextPrograms],
  );

  const channelsWithNext = useMemo(
    () => channels.map(withNext),
    [channels, withNext],
  );

  // Refresh expired listings at most once per clock tick, even if the server
  // still returns the old programme. Keep the previous page while loading.
  const expired =
    view === 'onNow' &&
    (filter === 'all'
      ? recommended.some((program) => program.endTime <= now)
      : channels.some(
          (channel) => channel.current && channel.current.endTime <= now,
        ));
  const loadedCount = channels.length;
  useEffect(() => {
    if (!expired) return;
    let active = true;
    const token = requestToken.current;
    const refresh = async () => {
      if (filter === 'all') {
        const programs = await getOnNowPrograms(session);
        if (active) setOnNowPrograms(orderOnNow(programs));
      } else {
        const page = await getLiveTvChannels(session, {
          filter,
          limit: loadedCount,
        });
        if (!active || token !== requestToken.current) return;
        setChannels(page.items);
        setTotalCount(page.totalCount);
        loadNextPrograms(page.items, token);
      }
    };
    refresh().catch(() => {
      // A transient failure can retry on the next tick.
    });
    return () => {
      active = false;
    };
  }, [expired, filter, loadedCount, loadNextPrograms, now, session]);

  const selectChannel = useCallback(
    (channel: LiveTvChannel) => {
      rememberedChannelId = channel.id;
      onSelectChannel?.(withNext(channel), channelsWithNext);
    },
    [channelsWithNext, onSelectChannel, withNext],
  );

  const isRecordings = view === 'recordings';

  // Recommendations are capped and do not carry channel category flags.
  // Use the server-filtered channels for both cards and channel switching.
  const onNowPrograms = useMemo(
    () =>
      filter === 'all'
        ? recommended.filter((program) => program.endTime > now)
        : orderOnNow(
            channelsWithNext.flatMap((channel) => {
              const {current, next} = nowAndNext(channel, now);
              if (!current || current.endTime <= now) return [];
              const tuned =
                current === channel.current
                  ? channel
                  : {...channel, current, next};
              return [{...current, channel: tuned}];
            }),
          ),
    [channelsWithNext, filter, now, recommended],
  );
  const recommendationsVisible = view === 'onNow' && filter === 'all';
  const loading = recommendationsVisible ? onNowLoading : isLoading;
  const failure = recommendationsVisible
    ? onNowFailed
      ? t('liveTv.loadFailed')
      : null
    : errorText;
  const empty = view === 'guide' ? !channels.length : !onNowPrograms.length;

  const changeView = (next: LiveTvView) => {
    rememberedView = next;
    guideTakesFocus.current = next === 'guide';
    setView(next);
  };

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <FocusableItem
          onPress={onBack}
          style={styles.pill}
          testID="livetv-back">
          <Text style={styles.pillText}>{t('common.back')}</Text>
        </FocusableItem>
        <Text style={styles.title}>{t('nav.liveTv')}</Text>
        <TVFocusGuideView style={styles.tabs}>
          {(isRecordings ? [] : filters).map((entry) => (
            <FocusableItem
              hasTVPreferredFocus={view === 'onNow' && entry === 'all'}
              key={entry}
              onPress={() => {
                guideTakesFocus.current = false;
                setFilter(entry);
              }}
              style={[styles.tab, filter === entry && styles.tabActive]}
              testID={`livetv-filter-${entry}`}>
              <Text style={styles.tabText}>{t(FILTER_LABELS[entry])}</Text>
            </FocusableItem>
          ))}
        </TVFocusGuideView>
        <TVFocusGuideView style={styles.views} trapFocusRight>
          {(['onNow', 'guide', 'recordings'] as const).map((entry) => (
            <FocusableItem
              focusRef={entry === 'guide' ? guideHeaderRef : undefined}
              key={entry}
              onPress={() => changeView(entry)}
              style={[styles.tab, view === entry && styles.tabActive]}
              testID={`livetv-view-${entry}`}>
              <Text style={styles.tabText}>
                {entry === 'onNow'
                  ? t('home.onNow')
                  : t(`liveTv.view.${entry}`)}
              </Text>
            </FocusableItem>
          ))}
        </TVFocusGuideView>
      </View>

      <Text style={styles.count}>
        {totalCount && !isRecordings
          ? tn('liveTv.channelCount', totalCount)
          : ''}
      </Text>

      {view === 'recordings' ? (
        <RecordingsView
          canManage={canRecord}
          onPlay={(item) => onPlayRecording?.(item)}
          session={session}
        />
      ) : view === 'guide' ? (
        channels.length ? (
          <LiveTvGuide
            canRecord={canRecord}
            channels={channelsWithNext}
            totalChannels={totalCount}
            hasTVPreferredFocus={guideTakesFocus.current}
            initialChannelId={rememberedChannelId}
            headerFocusRef={guideHeaderRef}
            key={filter}
            now={now}
            onNeedMore={loadMore}
            onSelectChannel={selectChannel}
            session={session}
          />
        ) : null
      ) : (
        <OnNowGrid
          programs={onNowPrograms}
          onNeedMore={filter === 'all' ? undefined : loadMore}
          now={now}
          onSelect={(program) => {
            rememberedChannelId = program.channel.id;
            const onNowChannels = Array.from(
              new Map(
                onNowPrograms.map((entry) => [entry.channel.id, entry.channel]),
              ).values(),
            );
            onSelectChannel?.(program.channel, onNowChannels);
          }}
        />
      )}

      {!isRecordings && loading ? (
        <ActivityIndicator style={styles.spinner} />
      ) : null}
      {!isRecordings && failure ? (
        <Text style={styles.error}>{failure}</Text>
      ) : null}
      {!isRecordings && !loading && !failure && empty ? (
        <Text style={styles.status}>
          {view === 'onNow' && (channels.length || isLoading || errorText)
            ? t('liveTv.noGuide')
            : filter === 'all'
            ? t('liveTv.noChannels')
            : t('liveTv.noneInFilter')}
        </Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  root: {backgroundColor: colors.surface.screen, flex: 1, padding: 14},
  header: {alignItems: 'center', flexDirection: 'row', marginBottom: 5},
  title: {
    color: colors.text.primary,
    fontSize: 12,
    fontWeight: '700',
    marginLeft: 6,
  },
  tabs: {flex: 1, flexDirection: 'row', marginHorizontal: 8},
  views: {flexDirection: 'row'},
  tab: {
    borderRadius: 4,
    marginRight: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  tabActive: {backgroundColor: colors.surface.raised},
  tabText: {color: colors.text.primary, fontSize: 10, fontWeight: '600'},
  pill: {borderRadius: 4, paddingHorizontal: 9, paddingVertical: 4},
  pillText: {color: colors.text.secondary, fontSize: 9},
  count: {color: colors.text.faint, fontSize: 7.5, marginBottom: 5},
  spinner: {marginTop: 6},
  status: {color: colors.text.muted, fontSize: 9, marginTop: 6},
  error: {color: colors.text.error, fontSize: 8.5, marginTop: 6},
});
