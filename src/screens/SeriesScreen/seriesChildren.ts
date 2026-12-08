import {
  CHILD_ITEMS_MAX_RETRIES,
  CHILD_ITEMS_RETRY_MS,
  getEpisodes,
  getSeasons,
  isIncompleteSeasonList,
} from '../../services/jellyfin';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import {ServerProfile} from '../../services/storage';

/**
 * What a caller wants to know while a series' season tree loads. The loader
 * owns the retry rules; the caller owns its state and its retry timer.
 */
export interface SeriesChildrenSink {
  /** False once the caller has gone away; nothing more is reported. */
  isActive: () => boolean;
  /** Called at the start of every attempt; drop any pending retry timer. */
  clearRetry: () => void;
  /** Schedules the next attempt after the delay. */
  scheduleRetry: (run: () => void, delayMs: number) => void;
  onLoading: (loading: boolean) => void;
  onAwaiting: (awaiting: boolean) => void;
  onSeasons: (seasons: JellyfinMediaItem[]) => void;
  /** The series' own episode list, when it never got a season list. */
  onFlatEpisodes: (episodes: JellyfinMediaItem[]) => void;
  onError: (error: unknown) => void;
}

/**
 * A server may build a series' season and episode tree while a client is
 * browsing it, so an empty or single stub season is not necessarily the
 * final answer. Ask again a moment later before calling it empty, and fall
 * back to the series' full episode list when no season ever appears.
 */
export const loadSeriesChildren = async (
  serverProfile: ServerProfile,
  seriesId: string,
  sink: SeriesChildrenSink,
  attempt = 0,
): Promise<void> => {
  sink.clearRetry();
  sink.onLoading(true);

  try {
    const seasonResults = await getSeasons(
      serverProfile.serverUrl,
      serverProfile.accessToken,
      serverProfile.userId,
      seriesId,
    );

    if (!sink.isActive()) {
      return;
    }

    sink.onSeasons(seasonResults);

    if (
      isIncompleteSeasonList(seasonResults) &&
      attempt < CHILD_ITEMS_MAX_RETRIES
    ) {
      sink.onAwaiting(true);
      sink.scheduleRetry(() => {
        loadSeriesChildren(serverProfile, seriesId, sink, attempt + 1);
      }, CHILD_ITEMS_RETRY_MS);
      return;
    }

    sink.onLoading(false);
    sink.onAwaiting(false);

    if (!seasonResults.length) {
      // No season list at all: the episodes may still be reachable
      // directly, so show them flat rather than a dead end.
      const allEpisodes = await getEpisodes(
        serverProfile.serverUrl,
        serverProfile.accessToken,
        serverProfile.userId,
        seriesId,
      );

      if (sink.isActive()) {
        sink.onFlatEpisodes(allEpisodes);
      }
    }
  } catch (error) {
    if (sink.isActive()) {
      sink.onLoading(false);
      sink.onAwaiting(false);
      sink.onError(error);
    }
  }
};
