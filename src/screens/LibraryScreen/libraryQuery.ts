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
