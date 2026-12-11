import type {JellyfinMediaItem} from '../../services/jellyfin';
import type {GetItemsOptions} from '../../services/jellyfin/types';
import {LIBRARY_PAGE_SIZE} from './libraryScope';
import type {LibrarySort, ScopeCursors} from './libraryQuery';
import type {ShuffleSource} from './shuffleSource';

/**
 * The films after the one picked on a library page, in the page's order:
 * `ids` is what was loaded, `source` reads the pages after it as they are
 * needed. Next in the player follows it.
 */
export interface PlayOrder {
  ids: string[];
  source?: ShuffleSource;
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
 * The pages after what the screen had loaded, a page per `next`. It keeps
 * its own read position, so the screen's own paging is left alone. A page
 * with no new films is read past; empty means the end.
 */
export const createPageSource = (
  fetchPage: FetchPage,
  query: GetItemsOptions,
  startIndex: number,
  cursors: ScopeCursors | null,
): ShuffleSource => {
  let position = startIndex;
  let total = Infinity;
  let held = cursors;
  const given = new Set<string>();
  return {
    next: async () => {
      while (position < total) {
        const {page, cursors: after} = await fetchPage(
          {...query, limit: LIBRARY_PAGE_SIZE, startIndex: position},
          false,
          held,
        );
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
          return ids;
        }
      }
      return [];
    },
    restart: () => {},
  };
};

/**
 * The order for a film picked on the page, or undefined where Next would
 * surprise: a random sort has no "after", and a show or folder is not a film.
 */
export const libraryPlayOrder = ({
  items,
  index,
  sort,
  fetchPage,
  query,
  cursors,
  nextStart,
}: {
  items: JellyfinMediaItem[];
  index: number;
  sort: LibrarySort;
  fetchPage: FetchPage;
  query: GetItemsOptions;
  cursors: ScopeCursors | null;
  /** Where the screen's own next page would start. */
  nextStart: number;
}): PlayOrder | undefined => {
  const picked = items[index];
  if (sort === 'random' || !picked || !isPlayableFilm(picked)) {
    return undefined;
  }
  return {
    ids: playOrderFrom(items, index),
    source: createPageSource(fetchPage, query, nextStart, cursors),
  };
};
