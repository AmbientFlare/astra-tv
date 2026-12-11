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

/** Film id -> the collections holding it, in the box sets' name order. */
type CollectionIndex = Map<string, CollectionRef[]>;

// Per app session, one index per server and user.
const indexes = new Map<string, Promise<CollectionIndex | null>>();

/** Forgets what was read; for tests. */
export const resetCollectionCache = () => indexes.clear();

const getItems = async (
  serverUrl: string,
  accessToken: string,
  userId: string,
  params: Record<string, string | number | boolean | undefined>,
): Promise<RawItem[]> => {
  const response = await getJson<{Items?: RawItem[]}>(
    buildUrl(normalizeServerUrl(serverUrl), `/Users/${userId}/Items`, params),
    {headers: getAuthHeaders(accessToken)},
  );
  return response.Items ?? [];
};

const buildIndex = async (
  serverUrl: string,
  accessToken: string,
  userId: string,
): Promise<CollectionIndex | null> => {
  // One over the limit tells "exactly 500" from "more than 500".
  const boxSets = await getItems(serverUrl, accessToken, userId, {
    IncludeItemTypes: 'BoxSet',
    Recursive: true,
    SortBy: 'SortName',
    SortOrder: 'Ascending',
    Fields: '',
    EnableImages: false,
    Limit: MAX_BOX_SETS + 1,
  });
  if (boxSets.length > MAX_BOX_SETS) {
    return null;
  }
  const children: RawItem[][] = new Array(boxSets.length);
  for (let start = 0; start < boxSets.length; start += READ_AT_ONCE) {
    await Promise.all(
      boxSets.slice(start, start + READ_AT_ONCE).map(async (boxSet, offset) => {
        children[start + offset] = await getItems(
          serverUrl,
          accessToken,
          userId,
          {ParentId: boxSet.Id, Fields: '', EnableImages: false},
        );
      }),
    );
  }
  const index: CollectionIndex = new Map();
  boxSets.forEach((boxSet, at) => {
    const ref = {id: boxSet.Id, size: children[at].length};
    for (const child of children[at]) {
      const held = index.get(child.Id);
      if (held) {
        held.push(ref);
      } else {
        index.set(child.Id, [ref]);
      }
    }
  });
  return index;
};

const getIndex = (serverUrl: string, accessToken: string, userId: string) => {
  const key = `${normalizeServerUrl(serverUrl)}|${userId}`;
  let held = indexes.get(key);
  if (!held) {
    held = buildIndex(serverUrl, accessToken, userId);
    indexes.set(key, held);
    // A failed read is not kept: the next film tries again.
    held.catch(() => {
      if (indexes.get(key) === held) {
        indexes.delete(key);
      }
    });
  }
  return held;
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
): Promise<string | null> => {
  try {
    const index = await getIndex(serverUrl, accessToken, userId);
    const held = index?.get(movieId);
    if (!held?.length) {
      return null;
    }
    const smallest = held.reduce((best, ref) =>
      ref.size < best.size ? ref : best,
    );
    const films = await getItems(serverUrl, accessToken, userId, {
      ParentId: smallest.id,
      SortBy: 'PremiereDate,ProductionYear,SortName',
      SortOrder: 'Ascending',
      Fields: '',
      EnableImages: false,
    });
    const at = films.findIndex((film) => film.Id === movieId);
    if (at < 0) {
      return null;
    }
    return films.slice(at + 1).find(isPlayable)?.Id ?? null;
  } catch {
    return null;
  }
};
