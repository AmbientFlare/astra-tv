import {useCallback, useEffect, useRef, useState} from 'react';
import {
  getEpisodes,
  getItemDetails,
  getSeriesNextUp,
  getSimilarItems,
} from '../../services/jellyfin';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import {ServerProfile} from '../../services/storage';
import {loadSeriesChildren} from './seriesChildren';

export type EpisodesState = 'loading' | 'ready' | 'empty' | 'error';

type ItemPatch = Partial<JellyfinMediaItem>;

const applyPatch = (
  items: JellyfinMediaItem[],
  id: string,
  patch: ItemPatch,
) => items.map((entry) => (entry.id === id ? {...entry, ...patch} : entry));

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
  const [episodesState, setEpisodesState] =
    useState<EpisodesState>('loading');
  const [nextUp, setNextUp] = useState<JellyfinMediaItem | null>(null);
  const [similar, setSimilar] = useState<JellyfinMediaItem[]>([]);
  const [reloadToken, setReloadToken] = useState(0);
  const allEpisodesCache = useRef<Promise<JellyfinMediaItem[]> | null>(null);
  const initialSeasonRef = useRef(initialSeasonId);
  initialSeasonRef.current = initialSeasonId;

  useEffect(() => {
    let active = true;
    getItemDetails(
      serverProfile.serverUrl,
      serverProfile.accessToken,
      serverProfile.userId,
      seriesId,
    )
      .then((result) => active && setSeries(result))
      .catch(() => undefined);
    getSeriesNextUp(
      serverProfile.serverUrl,
      serverProfile.accessToken,
      serverProfile.userId,
      seriesId,
    )
      .then((result) => active && setNextUp(result))
      .catch(() => active && setNextUp(null));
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
  }, [seriesId, serverProfile]);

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
  // list is replaced so a retry that fills in a stub season shows its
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
  }, [seriesId, seasonId, seasons, reloadToken, serverProfile]);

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

  const patchEpisode = useCallback(
    (id: string, patch: ItemPatch) =>
      setEpisodes((current) => applyPatch(current, id, patch)),
    [],
  );

  const patchSeason = useCallback(
    (id: string, patch: ItemPatch) =>
      setSeasons((current) => applyPatch(current, id, patch)),
    [],
  );

  return {
    series,
    seasons,
    seasonId,
    selectSeason: setSeasonId,
    episodes,
    episodesState,
    retry,
    nextUp,
    similar,
    allEpisodes,
    patchEpisode,
    patchSeason,
  };
};
