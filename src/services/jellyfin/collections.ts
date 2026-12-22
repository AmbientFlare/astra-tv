import {onMemoryTrim} from '../memoryTrim';
import {buildUrl, getAuthHeaders, getJson, normalizeServerUrl} from './http';

/** More box sets than this and the lookup is not worth its requests. */
const MAX_BOX_SETS = 500;
const READ_AT_ONCE = 4;

interface RawItem {
  Id: string;
  Type?: string;
  LocationType?: string;
}

interface CollectionRef {
  id: string;
  size: number;
}

// Only the smallest collection is used. Keep one reference per title,
// resolving equal sizes in the server's alphabetical order.
type CollectionIndex = Map<string, CollectionRef>;
type Signal = AbortController['signal'];

interface Lookup {
  controller: AbortController;
  result: Promise<CollectionIndex | null>;
  readers: number;
  complete: boolean;
}

// The player only needs the current session. A changed sign-in or a
// memory warning discards the previous index and any unfinished batches.
let current: Lookup | undefined;
let owner: {url: string; user: string; token: string} | undefined;

export const resetCollectionCache = () => {
  current?.controller.abort();
  current = undefined;
  owner = undefined;
};
onMemoryTrim(resetCollectionCache);

const getItems = async (
  serverUrl: string,
  accessToken: string,
  userId: string,
  params: Record<string, string | number | boolean | undefined>,
  signal?: Signal,
): Promise<RawItem[]> => {
  const response = await getJson<{Items?: RawItem[]}>(
    buildUrl(normalizeServerUrl(serverUrl), `/Users/${userId}/Items`, params),
    {headers: getAuthHeaders(accessToken), signal},
  );
  return response.Items ?? [];
};

const buildIndex = async (
  serverUrl: string,
  accessToken: string,
  userId: string,
  signal: Signal,
): Promise<CollectionIndex | null> => {
  // One over the limit tells "exactly 500" from "more than 500".
  const boxSets = await getItems(
    serverUrl,
    accessToken,
    userId,
    {
      IncludeItemTypes: 'BoxSet',
      Recursive: true,
      SortBy: 'SortName',
      SortOrder: 'Ascending',
      Fields: '',
      EnableImages: false,
      Limit: MAX_BOX_SETS + 1,
    },
    signal,
  );
  if (boxSets.length > MAX_BOX_SETS) {
    return null;
  }
  const index: CollectionIndex = new Map();
  for (let start = 0; start < boxSets.length; start += READ_AT_ONCE) {
    if (signal.aborted) return null;
    const batch = boxSets.slice(start, start + READ_AT_ONCE);
    const children = await Promise.all(
      batch.map(({Id}) =>
        getItems(
          serverUrl,
          accessToken,
          userId,
          {ParentId: Id, Fields: '', EnableImages: false},
          signal,
        ),
      ),
    );
    if (signal.aborted) return null;
    // Fold a batch before reading the next. Never retain all 500 responses.
    children.forEach((items, i) => {
      const ref = {id: batch[i].Id, size: items.length};
      for (const child of items) {
        const best = index.get(child.Id);
        if (!best || ref.size < best.size) index.set(child.Id, ref);
      }
    });
  }
  return index;
};

const getIndex = async (
  serverUrl: string,
  token: string,
  user: string,
  signal?: Signal,
) => {
  const url = normalizeServerUrl(serverUrl);
  if (
    !current ||
    owner?.url !== url ||
    owner.user !== user ||
    owner.token !== token
  ) {
    resetCollectionCache();
    const controller = new AbortController();
    owner = {url, user, token};
    current = {
      controller,
      result: buildIndex(url, token, user, controller.signal),
      readers: 0,
      complete: false,
    };
  }
  const lookup = current;
  lookup.readers++;
  const cancel = () => {
    if (--lookup.readers === 0 && !lookup.complete && current === lookup) {
      resetCollectionCache();
    }
  };
  signal?.addEventListener('abort', cancel, {once: true});
  try {
    const result = await lookup.result;
    lookup.complete = true;
    return lookup.controller.signal.aborted ? null : result;
  } catch {
    if (current === lookup) resetCollectionCache();
    return null;
  } finally {
    signal?.removeEventListener('abort', cancel);
    if (!signal?.aborted) lookup.readers--;
  }
};

const isPlayable = (item: RawItem) =>
  (item.Type === 'Movie' || item.Type === 'Video') &&
  item.LocationType?.toLowerCase() !== 'virtual';

/**
 * The film after `movieId` in the smallest collection that holds it (ties go
 * to the first by name), in release order. Null when it is in none, is the
 * last one, or any request fails.
 */
export const nextInCollection = async (
  serverUrl: string,
  accessToken: string,
  userId: string,
  movieId: string,
  signal?: Signal,
): Promise<string | null> => {
  try {
    if (signal?.aborted) return null;
    const index = await getIndex(serverUrl, accessToken, userId, signal);
    const smallest = index?.get(movieId);
    if (!smallest || signal?.aborted) return null;
    const films = await getItems(
      serverUrl,
      accessToken,
      userId,
      {
        ParentId: smallest.id,
        SortBy: 'PremiereDate,ProductionYear,SortName',
        SortOrder: 'Ascending',
        Fields: '',
        EnableImages: false,
      },
      signal,
    );
    if (signal?.aborted) return null;
    const at = films.findIndex((film) => film.Id === movieId);
    if (at < 0) {
      return null;
    }
    for (let i = at + 1; i < films.length; i++) {
      if (isPlayable(films[i])) return films[i].Id;
    }
    return null;
  } catch {
    return null;
  }
};
