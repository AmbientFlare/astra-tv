/**
 * Libraries the viewer hid in Astra stay hidden everywhere: on Home, in
 * search and in the menu. The server has no "hidden" flag, so when anything
 * is hidden each request is asked once per visible library (ParentId) and the
 * answers merged. With nothing hidden, callers make the single request they
 * always made.
 */
import type {
  JellyfinGenreSummary,
  JellyfinLibrary,
  JellyfinMediaItem,
} from './types';
import {dedupeItems} from './dedupe';

export const visibleLibraries = (
  libraries: JellyfinLibrary[],
  hiddenIds: readonly string[],
): JellyfinLibrary[] =>
  hiddenIds.length === 0
    ? libraries
    : libraries.filter(({id}) => !hiddenIds.includes(id));

/**
 * Whether the libraries a request may cover are known. With some hidden, an
 * empty list is one still loading or failed, not one with nothing hidden.
 */
export const scopeKnown = (
  libraries: JellyfinLibrary[],
  hiddenIds: readonly string[],
): boolean => hiddenIds.length === 0 || libraries.length > 0;

/**
 * The library ids to ask one by one, or null when nothing is hidden (one
 * request without ParentId). `types` narrows to those collection types.
 * With libraries hidden but none known yet it is empty: ask nothing rather
 * than everything.
 */
export const scopeParentIds = (
  libraries: JellyfinLibrary[],
  hiddenIds: readonly string[],
  types?: string[],
): string[] | null => {
  if (!scopeKnown(libraries, hiddenIds)) {
    return [];
  }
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
export const acrossLibraries = async <T extends JellyfinMediaItem>(
  parentIds: string[] | null,
  fetch: (parentId?: string) => Promise<T[]>,
  opts: {compare?: (a: T, b: T) => number; limit?: number} = {},
): Promise<T[]> => {
  if (parentIds === null) {
    return dedupeItems(await fetch(undefined)) as T[];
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
  // A title in two libraries, or copied in from another server, shows once.
  const merged = dedupeItems(fulfilled.flat()) as T[];
  if (opts.compare) {
    merged.sort(opts.compare);
  }
  return opts.limit === undefined ? merged : merged.slice(0, opts.limit);
};

/** One genre across the libraries asked: its ids there and its title count. */
export interface MergedGenre {
  name: string;
  /** The genre's id in each library that has it, without repeats. */
  ids: string[];
  /** Summed over the libraries; undefined when no server answer said. */
  count?: number;
  backdropUrl?: string;
  /** The libraries it was found in; empty when every library was asked at once. */
  parentIds: string[];
}

/**
 * The genres of `fetch` asked once (parentIds null) or once per library,
 * merged by name in any case, sorted by name. A genre the server says has no
 * titles is left out. As with acrossLibraries, one library failing leaves
 * the others.
 */
export const genresAcrossLibraries = async (
  parentIds: string[] | null,
  fetch: (parentId?: string) => Promise<JellyfinGenreSummary[]>,
): Promise<MergedGenre[]> => {
  const asks = parentIds ?? [undefined];
  if (asks.length === 0) {
    return [];
  }
  const settled = await Promise.allSettled(asks.map((id) => fetch(id)));
  if (settled.every((result) => result.status === 'rejected')) {
    throw (settled[0] as PromiseRejectedResult).reason;
  }
  const byName = new Map<string, MergedGenre>();
  settled.forEach((result, index) => {
    if (result.status === 'rejected') {
      return;
    }
    const parentId = asks[index];
    for (const genre of result.value) {
      const key = genre.name.trim().toLowerCase();
      const merged = byName.get(key) ?? {
        name: genre.name,
        ids: [],
        parentIds: [],
      };
      if (!merged.ids.includes(genre.id)) {
        merged.ids.push(genre.id);
      }
      if (parentId !== undefined && !merged.parentIds.includes(parentId)) {
        merged.parentIds.push(parentId);
      }
      if (genre.count !== undefined) {
        merged.count = (merged.count ?? 0) + genre.count;
      }
      merged.backdropUrl = merged.backdropUrl ?? genre.backdropUrl;
      byName.set(key, merged);
    }
  });
  return Array.from(byName.values())
    .filter(({count}) => count !== 0)
    .sort((a, b) =>
      a.name.localeCompare(b.name, undefined, {sensitivity: 'base'}),
    );
};

/** Newest first by the date the server added it; undated items last. */
export const newestFirst = (a: JellyfinMediaItem, b: JellyfinMediaItem) =>
  (b.dateCreated ?? '').localeCompare(a.dateCreated ?? '');
