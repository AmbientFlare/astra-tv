import {useCallback, useEffect, useMemo, useState} from 'react';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';

/**
 * Which episode the viewer is on: set while a card in the episode row has
 * focus, null once focus is on the buttons or the season pills above it.
 * Moving down to Cast or Similar leaves it, so the cast stays the episode's.
 */
export const useSeriesFocus = (
  episodes: JellyfinMediaItem[],
  focusEpisodeId?: string,
) => {
  const [focusedId, setFocusedId] = useState<string | null>(
    focusEpisodeId ?? null,
  );
  // The episode asked for takes focus once; after that the viewer steers.
  const [settled, setSettled] = useState(false);

  const focusEpisode = useCallback((episode: JellyfinMediaItem) => {
    setFocusedId(episode.id);
    setSettled(true);
  }, []);
  const leaveEpisodes = useCallback(() => {
    setFocusedId(null);
    setSettled(true);
  }, []);

  // Read off the current list, so a patched episode shows its new state.
  const focused = useMemo(
    () =>
      focusedId
        ? episodes.find((episode) => episode.id === focusedId) ?? null
        : null,
    [episodes, focusedId],
  );

  return {
    focused,
    focusEpisode,
    leaveEpisodes,
    initialFocusId: settled ? undefined : focusEpisodeId,
  };
};

/**
 * Opening on an episode of another season: look it up among every episode
 * and open its season. Nothing to do when the season is already known.
 */
export const useFocusSeason = (
  focusEpisodeId: string | undefined,
  initialSeasonId: string | undefined,
  allEpisodes: () => Promise<JellyfinMediaItem[]>,
  selectSeason: (id: string) => void,
) => {
  useEffect(() => {
    if (!focusEpisodeId || initialSeasonId) {
      return undefined;
    }
    let active = true;
    allEpisodes()
      .then((list) => {
        const target = list.find((episode) => episode.id === focusEpisodeId);
        const seasonId = target?.seasonId ?? target?.parentId;
        if (active && seasonId) {
          selectSeason(seasonId);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [allEpisodes, focusEpisodeId, initialSeasonId, selectSeason]);
};

/**
 * What the pill plays: the next episode up, else the series' first so the
 * pill is never hidden once next up has settled (no pill before, so it does
 * not flip from Play to Resume). Specials (season 0) are skipped when there is
 * anything else.
 */
export const useStartEpisode = (
  nextUp: JellyfinMediaItem | null,
  nextUpSettled: boolean,
  allEpisodes: () => Promise<JellyfinMediaItem[]>,
) => {
  // Tagged with the list it came from, so another series' first episode is
  // never offered.
  const [first, setFirst] = useState<{
    from: () => Promise<JellyfinMediaItem[]>;
    episode: JellyfinMediaItem | null;
  } | null>(null);
  useEffect(() => {
    if (nextUp || !nextUpSettled) {
      return undefined;
    }
    let active = true;
    allEpisodes()
      .then((list) => {
        if (active) {
          setFirst({
            from: allEpisodes,
            episode:
              list.find((episode) => episode.parentIndexNumber !== 0) ??
              list[0] ??
              null,
          });
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [allEpisodes, nextUp, nextUpSettled]);
  return (
    nextUp ??
    (nextUpSettled && first?.from === allEpisodes ? first.episode : null)
  );
};
