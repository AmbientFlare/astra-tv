import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {t} from '../../i18n';
import {
  getEpisodes,
  getItemDetails,
  getSeriesNextUp,
  dedupeItems,
  getSimilarItems,
  isMissingItemError,
} from '../../services/jellyfin';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import {ServerProfile} from '../../services/storage';
import {loadSeriesChildren} from './seriesChildren';

export type EpisodesState = 'loading' | 'ready' | 'empty' | 'error';

type ItemPatch = Partial<JellyfinMediaItem>;

const applyPatch = (items: JellyfinMediaItem[], id: string, patch: ItemPatch) =>
  items.map((entry) => (entry.id === id ? {...entry, ...patch} : entry));

interface SeriesDataOptions {
  seriesId: string;
  initialSeasonId?: string;
  serverProfile: ServerProfile;
}

/**
 * Everything the series page shows: the series, its seasons (with the
 * on-demand retry for a tree the server is still building), the selected
 * season's episodes, what to watch next and similar titles.
 */
export const useSeriesData = ({
  seriesId,
  initialSeasonId,
  serverProfile,
}: SeriesDataOptions) => {
  const [series, setSeries] = useState<JellyfinMediaItem | null>(null);
  const [seasons, setSeasons] = useState<JellyfinMediaItem[]>([]);
  const [seasonId, setSeasonId] = useState<string | null>(null);
  const [episodes, setEpisodes] = useState<JellyfinMediaItem[]>([]);
  const [episodesState, setEpisodesState] = useState<EpisodesState>('loading');
  const [seriesError, setSeriesError] = useState<string | null>(null);
  const [nextUpSettled, setNextUpSettled] = useState(false);
  const [nextUp, setNextUp] = useState<JellyfinMediaItem | null>(null);
  const [similar, setSimilar] = useState<JellyfinMediaItem[]>([]);
  const [reloadToken, setReloadToken] = useState(0);
  // Counts distinct season lists the server sent.
  const [seasonsToken, setSeasonsToken] = useState(0);
  const seasonsKey = useRef('');
  const allEpisodesCache = useRef<Promise<JellyfinMediaItem[]> | null>(null);
  const initialSeasonRef = useRef(initialSeasonId);
  initialSeasonRef.current = initialSeasonId;

  // Handed another series, drop the last one's before this render commits,
  // so no effect asks for its season under the new series and nothing of it
  // shows or plays while the new one loads.
  const [loadedFor, setLoadedFor] = useState(seriesId);
  if (loadedFor !== seriesId) {
    setLoadedFor(seriesId);
    setSeries(null);
    setSeriesError(null);
    setSeasons([]);
    setSeasonId(null);
    setEpisodes([]);
    setEpisodesState('loading');
    setNextUp(null);
    setNextUpSettled(false);
    setSimilar([]);
  }

  useEffect(() => {
    let active = true;
    getItemDetails(
      serverProfile.serverUrl,
      serverProfile.accessToken,
      serverProfile.userId,
      seriesId,
    )
      .then((result) => {
        if (active) {
          setSeries(result);
          setSeriesError(null);
        }
      })
      .catch((error) => {
        if (active) {
          // A server can drop an item between listing it and being asked for
          // it; say so plainly rather than showing the raw request failure.
          setSeriesError(
            isMissingItemError(error)
              ? t('detail.itemGone')
              : error instanceof Error
              ? error.message
              : t('detail.loadItemFailed'),
          );
        }
      });
    getSeriesNextUp(
      serverProfile.serverUrl,
      serverProfile.accessToken,
      serverProfile.userId,
      seriesId,
    )
      .then((result) => active && setNextUp(result))
      .catch(() => active && setNextUp(null))
      .then(() => active && setNextUpSettled(true));
    getSimilarItems(
      serverProfile.serverUrl,
      serverProfile.accessToken,
      seriesId,
      serverProfile.userId,
    )
      .then((results) => active && setSimilar(results))
      .catch(() => active && setSimilar([]));
    return () => {
      active = false;
    };
  }, [seriesId, serverProfile, reloadToken]);

  // Seasons, and the flat episode list when a series never gets any.
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;

    loadSeriesChildren(serverProfile, seriesId, {
      isActive: () => active,
      clearRetry: () => {
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
      },
      scheduleRetry: (run, delayMs) => {
        timer = setTimeout(() => {
          timer = null;
          run();
        }, delayMs);
      },
      onLoading: () => undefined,
      onAwaiting: () => undefined,
      onSeasons: (results) => {
        setSeasons(results);
        // The same list asked for again, or a patched season, is not new.
        const key = results.map((entry) => `${entry.id}:${entry.childCount}`);
        if (key.join() !== seasonsKey.current) {
          seasonsKey.current = key.join();
          setSeasonsToken((token) => token + 1);
        }
        // Keep the viewer's pick across a retry; otherwise the season asked
        // for, otherwise the first.
        setSeasonId((current) => {
          const has = (id?: string | null) =>
            !!id && results.some((entry) => entry.id === id);
          if (has(current)) {
            return current;
          }
          return has(initialSeasonRef.current)
            ? (initialSeasonRef.current as string)
            : results[0]?.id ?? null;
        });
      },
      onFlatEpisodes: (results) => {
        setEpisodes(results);
        setEpisodesState(results.length ? 'ready' : 'empty');
      },
      onError: () => setEpisodesState('error'),
    });

    return () => {
      active = false;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    };
  }, [seriesId, serverProfile, reloadToken]);

  // The selected season's episodes, fetched by id: a season card can be
  // chosen while the season object is still a stub. Re-runs when the season
  // list is sent again so a retry that fills in a stub season shows its
  // episodes.
  useEffect(() => {
    if (!seasonId) {
      return undefined;
    }
    let active = true;
    setEpisodesState('loading');
    getEpisodes(
      serverProfile.serverUrl,
      serverProfile.accessToken,
      serverProfile.userId,
      seriesId,
      seasonId,
    )
      .then((results) => {
        if (active) {
          setEpisodes(results);
          setEpisodesState(results.length ? 'ready' : 'empty');
        }
      })
      .catch(() => active && setEpisodesState('error'));
    return () => {
      active = false;
    };
  }, [seriesId, seasonId, seasonsToken, reloadToken, serverProfile]);

  useEffect(() => {
    allEpisodesCache.current = null;
  }, [seriesId, serverProfile]);

  const retry = useCallback(() => {
    setEpisodesState('loading');
    setReloadToken((token) => token + 1);
  }, []);

  const allEpisodes = useCallback(() => {
    if (!allEpisodesCache.current) {
      const request = getEpisodes(
        serverProfile.serverUrl,
        serverProfile.accessToken,
        serverProfile.userId,
        seriesId,
      );
      allEpisodesCache.current = request;
      // A failed request is not cached, so the next ask tries again.
      request.catch(() => {
        if (allEpisodesCache.current === request) {
          allEpisodesCache.current = null;
        }
      });
    }
    return allEpisodesCache.current;
  }, [seriesId, serverProfile]);

  // Patches also reach the whole-series list, so a later Random or Shuffle
  // sees the new watched and favorite state. A list not asked for yet is
  // fetched fresh, so it needs none.
  const patchEpisode = useCallback((id: string, patch: ItemPatch) => {
    setEpisodes((current) => applyPatch(current, id, patch));
    const cached = allEpisodesCache.current;
    if (cached) {
      const patched = cached.then((list) => applyPatch(list, id, patch));
      allEpisodesCache.current = patched;
      patched.catch(() => {
        if (allEpisodesCache.current === patched) {
          allEpisodesCache.current = null;
        }
      });
    }
  }, []);

  const patchSeason = useCallback(
    (id: string, patch: ItemPatch) =>
      setSeasons((current) => applyPatch(current, id, patch)),
    [],
  );

  // Copies of this show, and of each other, from another server stay out.
  const shownSimilar = useMemo(
    () => dedupeItems(similar, series ? [series] : []),
    [similar, series],
  );

  return {
    series,
    seriesError,
    seasons,
    seasonId,
    selectSeason: setSeasonId,
    episodes,
    episodesState,
    retry,
    nextUp,
    nextUpSettled,
    similar: shownSimilar,
    allEpisodes,
    patchEpisode,
    patchSeason,
  };
};
