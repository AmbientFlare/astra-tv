import {useCallback, useEffect, useMemo, useState} from 'react';
import {getLatestItems} from '../../services/jellyfin';
import type {JellyfinLibrary, JellyfinMediaItem} from '../../services/jellyfin';
import {
  acrossLibraries,
  newestFirst,
  scopeParentIds,
} from '../../services/jellyfin/libraryScope';
import {
  addRecentSearch,
  clearRecentSearches,
  readRecentSearches,
  recentSearchKey,
  ServerProfile,
} from '../../services/storage';

const LATEST_LIMIT = 24;

/**
 * What the page shows before anything is typed: this profile's recent
 * searches, and the newest movies and shows, scoped as Home scopes them.
 */
export const useIdleContent = (
  serverProfile: ServerProfile,
  libraries: JellyfinLibrary[],
  hiddenLibraryIds: readonly string[],
) => {
  const profileKey = recentSearchKey(serverProfile);
  const [recent, setRecent] = useState<string[]>([]);
  const [latest, setLatest] = useState<JellyfinMediaItem[]>([]);
  const hiddenKey = hiddenLibraryIds.join(',');
  // With libraries hidden, nothing loads until the library list is known: an
  // unscoped request would show the hidden ones' titles for a moment.
  const scopeReady = hiddenLibraryIds.length === 0 || libraries.length > 0;

  useEffect(() => {
    let active = true;
    readRecentSearches(profileKey)
      .then((list) => active && setRecent(list))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [profileKey]);

  const {serverUrl, accessToken, userId} = serverProfile;
  const movies = useMemo(
    () => scopeParentIds(libraries, hiddenLibraryIds, ['movies', '']),
    // hiddenKey stands in for the array, which may be rebuilt each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [libraries, hiddenKey],
  );
  const shows = useMemo(
    () => scopeParentIds(libraries, hiddenLibraryIds, ['tvshows', '']),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [libraries, hiddenKey],
  );
  useEffect(() => {
    if (!scopeReady) {
      return;
    }
    let active = true;
    const args = [serverUrl, accessToken, userId] as const;
    Promise.allSettled([
      acrossLibraries(
        movies,
        (parentId) => getLatestItems(...args, 'Movie', parentId),
        {compare: newestFirst, limit: LATEST_LIMIT},
      ),
      acrossLibraries(
        shows,
        (parentId) => getLatestItems(...args, 'Series', parentId),
        {compare: newestFirst, limit: LATEST_LIMIT},
      ),
    ]).then((settled) => {
      if (!active) {
        return;
      }
      setLatest(
        settled
          .flatMap((result) =>
            result.status === 'fulfilled' ? result.value : [],
          )
          .sort(newestFirst)
          .slice(0, LATEST_LIMIT),
      );
    });
    return () => {
      active = false;
    };
  }, [accessToken, movies, scopeReady, serverUrl, shows, userId]);

  /** Saves a term at the top of the list. */
  const remember = useCallback(
    (term: string) => {
      addRecentSearch(profileKey, term)
        .then(setRecent)
        .catch(() => undefined);
    },
    [profileKey],
  );
  const clearRecent = useCallback(() => {
    setRecent([]);
    clearRecentSearches(profileKey).catch(() => undefined);
  }, [profileKey]);

  return {recent, latest, remember, clearRecent};
};
