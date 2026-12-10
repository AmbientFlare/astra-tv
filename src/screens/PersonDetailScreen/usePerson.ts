import {useCallback, useEffect, useRef, useState} from 'react';
import {
  getItemsByPerson,
  getPerson,
  refreshPerson,
} from '../../services/jellyfin';
import {
  acrossLibraries,
  scopeKnown,
  scopeParentIds,
} from '../../services/jellyfin/libraryScope';
import type {
  JellyfinLibrary,
  JellyfinMediaItem,
  JellyfinPerson,
} from '../../services/jellyfin/types';
import {ServerProfile} from '../../services/storage';

/** How long the server gets to fetch a missing bio and photo before we ask again. */
const REFRESH_WAIT_MS = 4000;

interface UsePersonOptions {
  personId: string;
  personName?: string;
  serverProfile: ServerProfile;
  libraries: JellyfinLibrary[];
  hiddenLibraryIds: readonly string[];
}

const dateOf = (item: JellyfinMediaItem): number => {
  const premiere = item.premiereDate ? Date.parse(item.premiereDate) : NaN;
  if (!Number.isNaN(premiere)) {
    return premiere;
  }
  return item.productionYear
    ? Date.UTC(item.productionYear, 0, 1)
    : Number.NEGATIVE_INFINITY;
};

const newestFirstByDate = (a: JellyfinMediaItem, b: JellyfinMediaItem) =>
  dateOf(b) - dateOf(a);

/** A series name as two copies of it compare. */
const seriesNameKey = (name: string) =>
  name.trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Episodes collapse into their series, once each. The series item stands in
 * when the server returned it; otherwise one is built from the episode's
 * series fields. A copy of a series from another server has its own id, so
 * its episodes are matched to the series by name as well.
 */
const groupEpisodes = (items: JellyfinMediaItem[]): JellyfinMediaItem[] => {
  const byId = new Map(items.map((item) => [item.id, item]));
  const seriesByName = new Map<string, JellyfinMediaItem>();
  for (const item of items) {
    const key = seriesNameKey(item.name ?? '');
    if (item.type === 'Series' && key && !seriesByName.has(key)) {
      seriesByName.set(key, item);
    }
  }
  const grouped = new Map<string, JellyfinMediaItem>();
  const result: JellyfinMediaItem[] = [];
  for (const item of items) {
    if (item.type !== 'Episode' || !item.seriesId) {
      if (!grouped.has(item.id)) {
        grouped.set(item.id, item);
        result.push(item);
      }
      continue;
    }
    const nameKey = item.seriesName ? seriesNameKey(item.seriesName) : '';
    const real =
      byId.get(item.seriesId) ??
      (nameKey ? seriesByName.get(nameKey) : undefined);
    // A stand-in is found again by its name, so each copy's episodes share it.
    const key = real?.id ?? (nameKey ? `name:${nameKey}` : item.seriesId);
    const existing = grouped.get(key);
    if (existing) {
      // A stand-in takes the date of the newest of its episodes.
      if (!real && dateOf(item) > dateOf(existing)) {
        const index = result.indexOf(existing);
        const updated = {
          ...existing,
          premiereDate: item.premiereDate,
          productionYear: item.productionYear,
        };
        grouped.set(key, updated);
        result[index] = updated;
      }
      continue;
    }
    const series: JellyfinMediaItem = real ?? {
      id: item.seriesId,
      imageUrl: item.seriesPosterUrl,
      name: item.seriesName ?? item.name,
      premiereDate: item.premiereDate,
      productionYear: item.productionYear,
      seriesPosterUrl: item.seriesPosterUrl,
      type: 'Series',
    };
    grouped.set(key, series);
    result.push(series);
  }
  return result;
};

/**
 * A person, and the titles they appear in, newest first, without the ones in
 * libraries hidden in Astra. A person with neither bio nor photo is refreshed
 * on the server once, and read again after a short wait.
 */
export const usePerson = ({
  personId,
  personName,
  serverProfile,
  libraries,
  hiddenLibraryIds,
}: UsePersonOptions) => {
  const [person, setPerson] = useState<JellyfinPerson | null>(null);
  const [titles, setTitles] = useState<JellyfinMediaItem[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const mountedRef = useRef(true);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refreshedRef = useRef<string | null>(null);
  // Only the latest load lands: a retry, or the library list changing, can
  // start one while an older one is still out.
  const requestRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  const refreshOnce = useCallback(
    async (loaded: JellyfinPerson) => {
      if (
        loaded.overview ||
        loaded.hasImage ||
        refreshedRef.current === personId
      ) {
        return;
      }
      refreshedRef.current = personId;
      try {
        await refreshPerson(
          serverProfile.serverUrl,
          serverProfile.accessToken,
          personId,
        );
      } catch {
        // Nothing to show for a failed refresh; the page stays as it is.
      }
      if (!mountedRef.current) {
        return;
      }
      timerRef.current = setTimeout(async () => {
        timerRef.current = null;
        try {
          const reloaded = await getPerson(
            serverProfile.serverUrl,
            serverProfile.accessToken,
            personId,
            personName,
          );
          if (mountedRef.current && (reloaded.overview || reloaded.hasImage)) {
            setPerson(reloaded);
          }
        } catch {
          // Same: keep what is already shown.
        }
      }, REFRESH_WAIT_MS);
    },
    [personId, personName, serverProfile],
  );

  const load = useCallback(async () => {
    const request = ++requestRef.current;
    const current = () => mountedRef.current && requestRef.current === request;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setState('loading');
    try {
      const [personResult, items] = await Promise.all([
        getPerson(
          serverProfile.serverUrl,
          serverProfile.accessToken,
          personId,
          personName,
        ),
        acrossLibraries(
          scopeParentIds(libraries, hiddenLibraryIds),
          (parentId) =>
            getItemsByPerson(
              serverProfile.serverUrl,
              serverProfile.accessToken,
              serverProfile.userId,
              personId,
              parentId,
            ),
        ),
      ]);
      if (!current()) {
        return;
      }
      setPerson(personResult);
      setTitles(groupEpisodes(items).sort(newestFirstByDate));
      setState('ready');
      refreshOnce(personResult);
    } catch {
      if (current()) {
        setState('error');
      }
    }
  }, [
    hiddenLibraryIds,
    libraries,
    personId,
    personName,
    refreshOnce,
    serverProfile,
  ]);

  // With libraries hidden, titles wait for the library list: asking before
  // it is known would leave the hidden ones' titles out only by luck.
  const known = scopeKnown(libraries, hiddenLibraryIds);
  useEffect(() => {
    if (known) {
      load();
    }
  }, [known, load]);

  return {person, titles, state, retry: load};
};
