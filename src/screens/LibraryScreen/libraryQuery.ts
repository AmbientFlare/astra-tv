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

export type WatchedFilter = 'all' | 'unwatched' | 'watched';
export type QualityFilter = 'any' | '4k' | 'hd';

export interface LibraryFilters {
  watched: WatchedFilter;
  genreIds: string[];
  /** First year of each chosen decade: 1990 means 1990 to 1999. */
  decades: number[];
  ratings: string[];
  quality: QualityFilter;
  favorites: boolean;
  hasSubtitles: boolean;
}

export const EMPTY_FILTERS: LibraryFilters = {
  watched: 'all',
  genreIds: [],
  decades: [],
  ratings: [],
  quality: 'any',
  favorites: false,
  hasSubtitles: false,
};

/** How many filters are narrowing the view; each list counts once. */
export const activeFilterCount = (f: LibraryFilters): number =>
  [
    f.watched !== 'all',
    f.genreIds.length > 0,
    f.decades.length > 0,
    f.ratings.length > 0,
    f.quality !== 'any',
    f.favorites,
    f.hasSubtitles,
  ].filter(Boolean).length;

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
  if (filters.watched === 'unwatched') activeFilters.push('IsUnplayed');
  if (filters.watched === 'watched') activeFilters.push('IsPlayed');
  if (filters.favorites) activeFilters.push('IsFavorite');
  if (activeFilters.length) result.filters = activeFilters;
  if (filters.quality === '4k') result.is4K = true;
  if (filters.quality === 'hd') result.isHD = true;
  if (filters.genreIds.length) result.genreIds = filters.genreIds;
  if (filters.decades.length) {
    result.years = filters.decades.flatMap((decade) =>
      Array.from({length: 10}, (_, offset) => decade + offset),
    );
  }
  if (filters.ratings.length) result.officialRatings = filters.ratings;
  if (filters.hasSubtitles) result.hasSubtitles = true;
  return result;
};

/** A Library view over every library at once, narrowed to item types. */
export interface LibraryScope {
  kind: 'all';
  itemTypes: Array<'Movie' | 'Series'>;
  title: string;
  /** A genre's titles, opened from the Genres page; the title is its name. */
  genre?: boolean;
}

/** The sort a Library view opens on when its entry point names one. */
export interface LibraryInitialSort {
  by: LibrarySort;
  descending: boolean;
}

export interface LibraryEntryState {
  sortBy: LibrarySort;
  sortDescending: boolean;
  filters: LibraryFilters;
}

/** The filter fields an entry point or a saved session used to carry. */
interface LegacyFilterFields {
  unwatched?: boolean;
  fourKHdr?: boolean;
  filterUnwatched?: boolean;
  filterFavorites?: boolean;
  filterFourKHdr?: boolean;
}

type RestoredEntryState = Pick<LibraryEntryState, 'sortBy' | 'sortDescending'> &
  Partial<Pick<LibraryEntryState, 'filters'>> &
  LegacyFilterFields;

/**
 * Where a Library view's remembered state lives: one per library, and one per
 * cross-library view, so the two never restore each other's grid.
 */
export const sessionKey = (libraryId?: string, scope?: LibraryScope): string =>
  scope
    ? `all:${scope.itemTypes.join(',')}:${scope.genre ? 'genre:' : ''}${
        scope.title
      }`
    : libraryId ?? '';

/**
 * The sort and filters a view opens with. What the entry point names wins for
 * this visit; everything it leaves out comes from the remembered session.
 */
export const initialLibraryState = (
  restored?: RestoredEntryState,
  initialSort?: LibraryInitialSort,
  initialFilters?: Partial<LibraryFilters> & LegacyFilterFields,
): LibraryEntryState => {
  // A session saved before filters were one field carries the three booleans.
  const saved: LibraryFilters | undefined = restored
    ? restored.filters ?? {
        ...EMPTY_FILTERS,
        watched: restored.filterUnwatched ? 'unwatched' : 'all',
        favorites: restored.filterFavorites ?? false,
        quality: restored.filterFourKHdr ? '4k' : 'any',
      }
    : undefined;
  const {unwatched, fourKHdr, ...named} = initialFilters ?? {};
  const base = saved ?? EMPTY_FILTERS;
  return {
    sortBy: initialSort?.by ?? restored?.sortBy ?? 'name',
    sortDescending:
      initialSort?.descending ?? restored?.sortDescending ?? false,
    filters: {
      ...base,
      ...named,
      watched:
        named.watched ??
        (unwatched === undefined
          ? base.watched
          : unwatched
          ? 'unwatched'
          : 'all'),
      quality:
        named.quality ??
        (fourKHdr === undefined ? base.quality : fourKHdr ? '4k' : 'any'),
    },
  };
};

const sameList = <T>(a: T[], b: T[]) =>
  a.length === b.length && a.every((value, index) => value === b[index]);

export const sameFilters = (a: LibraryFilters, b: LibraryFilters) =>
  a.watched === b.watched &&
  a.quality === b.quality &&
  a.favorites === b.favorites &&
  a.hasSubtitles === b.hasSubtitles &&
  sameList(a.genreIds, b.genreIds) &&
  sameList(a.decades, b.decades) &&
  sameList(a.ratings, b.ratings);

export const sameEntryState = (a: RestoredEntryState, b: LibraryEntryState) => {
  const aState = initialLibraryState(a);
  return (
    aState.sortBy === b.sortBy &&
    aState.sortDescending === b.sortDescending &&
    sameFilters(aState.filters, b.filters)
  );
};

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
