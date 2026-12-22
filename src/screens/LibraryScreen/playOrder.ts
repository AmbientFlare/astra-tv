import type {JellyfinMediaItem} from '../../services/jellyfin';
import type {GetItemsOptions} from '../../services/jellyfin/types';
import {LIBRARY_PAGE_SIZE} from './libraryScope';
import type {LibrarySort, ScopeCursors} from './libraryQuery';
import type {ShuffleSource} from './shuffleSource';

/**
 * More of a page's order, read as the player runs out. It keeps every id it
 * has, so asking from the same film gives the same next film however often
 * the player asks.
 */
export interface PageSource extends ShuffleSource {
  /** The order so far: the loaded ids, then every film read since. */
  known: () => string[];
}

/** Page reads per ask before giving up for now; the next ask carries on. */
export const PAGE_READS_PER_ASK = 3;

/**
 * The films after the one picked on a library page, in the page's order:
 * `ids` is what was loaded, `source` reads the pages after it as they are
 * needed. Next in the player follows it.
 */
export interface PlayOrder {
  ids: string[];
  source?: PageSource;
}

/** One page of the screen's view; `from` overrides where a split view resumes. */
type FetchPage = (
  options: GetItemsOptions,
  fresh: boolean,
  from?: ScopeCursors | null,
) => Promise<{
  page: {items: JellyfinMediaItem[]; totalRecordCount: number};
  cursors: ScopeCursors | null;
}>;

/** A film, not a show, folder or box set, and one the server has a file for. */
export const isPlayableFilm = (item: JellyfinMediaItem): boolean =>
  (item.type === 'Movie' || item.type === 'Video') &&
  item.locationType?.toLowerCase() !== 'virtual';

/** The picked item's id, then the playable films after it; no id twice. */
export const playOrderFrom = (
  items: JellyfinMediaItem[],
  index: number,
): string[] => {
  const ids = [items[index].id];
  const seen = new Set(ids);
  for (const item of items.slice(index + 1)) {
    if (isPlayableFilm(item) && !seen.has(item.id)) {
      seen.add(item.id);
      ids.push(item.id);
    }
  }
  return ids;
};

/**
 * The pages after what the screen had loaded. It keeps its own read
 * position, so the screen's own paging is left alone, and caches every film
 * it reads in grid order (`known`). `next` reads only past the cache: up to
 * PAGE_READS_PER_ASK pages, passing over pages with no new films, and gives
 * the films it added. Asks made while a read is running share it. Empty
 * means the end, or nothing found yet; a later ask carries on from there.
 */
export const createPageSource = (
  fetchPage: FetchPage,
  query: GetItemsOptions,
  startIndex: number,
  cursors: ScopeCursors | null,
  loadedIds: string[] = [],
  knownTotal = Infinity,
): PageSource => {
  let position = startIndex;
  let total = knownTotal;
  let held = cursors;
  // Seeded with the loaded order: a page shifted by an insert on the server
  // must not hand a film back that is already in it.
  const cache = [...loadedIds];
  const given = new Set<string>(cache);
  let reading: Promise<string[]> | null = null;

  const read = async (): Promise<string[]> => {
    for (let reads = 0; reads < PAGE_READS_PER_ASK && position < total; ) {
      const {page, cursors: after} = await fetchPage(
        {...query, limit: LIBRARY_PAGE_SIZE, startIndex: position},
        false,
        held,
      );
      reads += 1;
      held = after;
      total = page.totalRecordCount;
      if (page.items.length === 0) {
        total = position;
        break;
      }
      position += page.items.length;
      const ids = page.items
        .filter(isPlayableFilm)
        .map(({id}) => id)
        .filter((id) => !given.has(id));
      if (ids.length > 0) {
        ids.forEach((id) => given.add(id));
        cache.push(...ids);
        return ids;
      }
    }
    return [];
  };

  return {
    next: () => {
      if (!reading) {
        reading = read().finally(() => {
          reading = null;
        });
      }
      return reading;
    },
    restart: () => {},
    known: () => [...cache],
  };
};

/**
 * The order for a film picked on the page, or undefined for a show or
 * folder, which is not a film. A random sort has no "after": the order is the
 * picked film alone, so Next is none rather than a guess from elsewhere.
 */
export const libraryPlayOrder = ({
  items,
  index,
  sort,
  fetchPage,
  query,
  cursors,
  nextStart,
  totalCount,
}: {
  items: JellyfinMediaItem[];
  index: number;
  sort: LibrarySort;
  fetchPage: FetchPage;
  query: GetItemsOptions;
  cursors: ScopeCursors | null;
  /** Where the screen's own next page would start. */
  nextStart: number;
  /** Size of the whole view, once the screen knows it. */
  totalCount?: number;
}): PlayOrder | undefined => {
  const picked = items[index];
  if (!picked || !isPlayableFilm(picked)) {
    return undefined;
  }
  if (sort === 'random') {
    return {ids: [picked.id]};
  }
  const ids = playOrderFrom(items, index);
  return {
    ids,
    source: createPageSource(
      fetchPage,
      query,
      nextStart,
      cursors,
      ids,
      totalCount,
    ),
  };
};
