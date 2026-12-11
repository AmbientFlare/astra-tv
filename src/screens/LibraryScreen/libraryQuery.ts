import type {
  GetItemsOptions,
  JellyfinSortBy,
} from '../../services/jellyfin/types';

export type LibrarySort =
  | 'name'
  | 'dateAdded'
  | 'releaseDate'
  | 'rating'
  | 'random';

export interface LibraryFilters {
  unwatched: boolean;
  fourKHdr: boolean;
  favorites: boolean;
  genreId?: string;
}

export type LibraryView = 'posters' | 'backdrops';

export const toItemsQuery = (
  sort: LibrarySort,
  ascending: boolean,
  filters: LibraryFilters,
): Partial<GetItemsOptions> => {
  const translatedSort: JellyfinSortBy = sort;
  const result: Partial<GetItemsOptions> = {
    sortBy: translatedSort,
    sortDescending: !ascending,
  };
  const activeFilters: NonNullable<GetItemsOptions['filters']> = [];
  if (filters.unwatched) activeFilters.push('IsUnplayed');
  if (filters.favorites) activeFilters.push('IsFavorite');
  if (activeFilters.length) result.filters = activeFilters;
  if (filters.fourKHdr) result.is4K = true;
  if (filters.genreId) result.genreIds = [filters.genreId];
  return result;
};

/** A Library view over every library at once, narrowed to item types. */
export interface LibraryScope {
  kind: 'all';
  itemTypes: Array<'Movie' | 'Series'>;
  title: string;
}

/** The sort a Library view opens on when its entry point names one. */
export interface LibraryInitialSort {
  by: LibrarySort;
  descending: boolean;
}

export interface LibraryEntryState {
  sortBy: LibrarySort;
  sortDescending: boolean;
  filterUnwatched: boolean;
  filterFavorites: boolean;
  filterFourKHdr: boolean;
}

/**
 * Where a Library view's remembered state lives: one per library, and one per
 * cross-library view, so the two never restore each other's grid.
 */
export const sessionKey = (libraryId?: string, scope?: LibraryScope): string =>
  scope ? `all:${scope.itemTypes.join(',')}:${scope.title}` : libraryId ?? '';

/**
 * The sort and filters a view opens with. What the entry point names wins for
 * this visit; everything it leaves out comes from the remembered session.
 */
export const initialLibraryState = (
  restored?: LibraryEntryState,
  initialSort?: LibraryInitialSort,
  initialFilters?: Partial<LibraryFilters>,
): LibraryEntryState => ({
  sortBy: initialSort?.by ?? restored?.sortBy ?? 'name',
  sortDescending: initialSort?.descending ?? restored?.sortDescending ?? false,
  filterUnwatched:
    initialFilters?.unwatched ?? restored?.filterUnwatched ?? false,
  filterFavorites:
    initialFilters?.favorites ?? restored?.filterFavorites ?? false,
  filterFourKHdr: initialFilters?.fourKHdr ?? restored?.filterFourKHdr ?? false,
});

export const sameEntryState = (a: LibraryEntryState, b: LibraryEntryState) =>
  a.sortBy === b.sortBy &&
  a.sortDescending === b.sortDescending &&
  a.filterUnwatched === b.filterUnwatched &&
  a.filterFavorites === b.filterFavorites &&
  a.filterFourKHdr === b.filterFourKHdr;

/** How far each library of a split view has been read. */
export type ScopeCursors = Record<string, {next: number; total: number | null}>;

interface Page<T> {
  items: T[];
  totalRecordCount: number;
}

/**
 * One page of a cross-library view when some libraries are hidden: the page
 * is shared out evenly between the libraries that still have items, and
 * topped up from the others when one runs out. One library failing leaves the
 * rest; only when every request in a round fails does the page fail.
 */
export const pageAcrossLibraries = async <T extends {id: string}>(
  parentIds: string[],
  fetch: (
    parentId: string,
    startIndex: number,
    limit: number,
  ) => Promise<Page<T>>,
  cursors: ScopeCursors | null,
  limit: number,
  compare?: (a: T, b: T) => number,
): Promise<{page: Page<T>; cursors: ScopeCursors}> => {
  const next: ScopeCursors = {};
  for (const id of parentIds) {
    next[id] = cursors?.[id] ?? {next: 0, total: null};
  }
  const open = (id: string) =>
    next[id].total === null || next[id].next < (next[id].total as number);
  const items: T[] = [];
  let anySucceeded = false;
  let firstError: unknown = null;

  for (let need = limit; need > 0; need = limit - items.length) {
    const active = parentIds.filter(open);
    if (active.length === 0) {
      break;
    }
    const share = Math.floor(need / active.length);
    const asks = active
      .map((id, index) => ({
        id,
        count: share + (index < need % active.length ? 1 : 0),
      }))
      .filter(({count}) => count > 0);
    const settled = await Promise.allSettled(
      asks.map(({id, count}) => fetch(id, next[id].next, count)),
    );
    settled.forEach((result, index) => {
      const {id, count} = asks[index];
      if (result.status === 'rejected') {
        firstError = firstError ?? result.reason;
        next[id] = {next: next[id].next, total: next[id].next};
        return;
      }
      anySucceeded = true;
      const got = result.value.items;
      const read = next[id].next + got.length;
      next[id] = {
        next: read,
        total: got.length < count ? read : result.value.totalRecordCount,
      };
      items.push(...got);
    });
  }

  if (!anySucceeded && firstError !== null) {
    throw firstError;
  }
  const seen = new Set<string>();
  const unique = items.filter(({id}) =>
    seen.has(id) ? false : (seen.add(id), true),
  );
  if (compare) {
    unique.sort(compare);
  }
  const totalRecordCount = parentIds.reduce(
    (sum, id) => sum + (next[id].total ?? next[id].next),
    0,
  );
  return {page: {items: unique, totalRecordCount}, cursors: next};
};

export const isLibraryScope = (
  library: {id: string} | LibraryScope,
): library is LibraryScope => 'kind' in library && library.kind === 'all';
