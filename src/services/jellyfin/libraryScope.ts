/**
 * Libraries the viewer hid in Astra stay hidden everywhere: on Home, in
 * search and in the menu. The server has no "hidden" flag, so when anything
 * is hidden each request is asked once per visible library (ParentId) and the
 * answers merged. With nothing hidden, callers make the single request they
 * always made.
 */
import type {JellyfinLibrary, JellyfinMediaItem} from './types';

export const visibleLibraries = (
  libraries: JellyfinLibrary[],
  hiddenIds: readonly string[],
): JellyfinLibrary[] =>
  hiddenIds.length === 0
    ? libraries
    : libraries.filter(({id}) => !hiddenIds.includes(id));

/**
 * The library ids to ask one by one, or null when nothing is hidden (one
 * request without ParentId). `types` narrows to those collection types.
 */
export const scopeParentIds = (
  libraries: JellyfinLibrary[],
  hiddenIds: readonly string[],
  types?: string[],
): string[] | null => {
  if (!libraries.some(({id}) => hiddenIds.includes(id))) {
    return null;
  }
  return visibleLibraries(libraries, hiddenIds)
    .filter(
      (library) => !types || types.includes(library.type?.toLowerCase() ?? ''),
    )
    .map(({id}) => id);
};

/**
 * Runs `fetch` once (parentIds null) or once per library in parallel, then
 * merges, drops repeats, sorts and caps. One library failing leaves the
 * others; only when every request fails does the whole thing fail.
 */
export const acrossLibraries = async <T extends {id: string}>(
  parentIds: string[] | null,
  fetch: (parentId?: string) => Promise<T[]>,
  opts: {compare?: (a: T, b: T) => number; limit?: number} = {},
): Promise<T[]> => {
  if (parentIds === null) {
    return fetch(undefined);
  }
  if (parentIds.length === 0) {
    return [];
  }
  const settled = await Promise.allSettled(parentIds.map((id) => fetch(id)));
  const fulfilled = settled.flatMap((result) =>
    result.status === 'fulfilled' ? [result.value] : [],
  );
  if (fulfilled.length === 0) {
    throw (settled[0] as PromiseRejectedResult).reason;
  }
  const seen = new Set<string>();
  const merged = fulfilled.flat().filter(({id}) => {
    if (seen.has(id)) {
      return false;
    }
    seen.add(id);
    return true;
  });
  if (opts.compare) {
    merged.sort(opts.compare);
  }
  return opts.limit === undefined ? merged : merged.slice(0, opts.limit);
};

/** Newest first by the date the server added it; undated items last. */
export const newestFirst = (a: JellyfinMediaItem, b: JellyfinMediaItem) =>
  (b.dateCreated ?? '').localeCompare(a.dateCreated ?? '');
