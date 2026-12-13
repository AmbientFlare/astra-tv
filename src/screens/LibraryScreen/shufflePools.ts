import type {ShuffleQuery} from '../../services/jellyfin';
import type {GetItemsOptions} from '../../services/jellyfin/types';
import type {LibraryScope} from './libraryQuery';
import type {ShufflePool} from './shuffleSource';

/** What a library of a kind Astra does not browse by type may hold to play. */
const PLAYABLE = 'Movie,Episode,MusicVideo,Video';

/**
 * Libraries with nothing to shuffle as video: music has its own shuffle, and
 * the rest hold no videos of their own.
 */
const NOT_VIDEO = new Set([
  'music',
  'audiobooks',
  'books',
  'photos',
  'playlists',
  'livetv',
  'boxsets',
]);

export const canShuffleLibrary = (
  libraryType: string | undefined,
  scope?: LibraryScope,
): boolean =>
  Boolean(scope) || !NOT_VIDEO.has(libraryType?.toLowerCase() ?? '');

/** The grid's filters as a shuffle asks them, unset ones left out. */
const filtersOf = (query: Partial<GetItemsOptions>) => {
  const out: Omit<ShuffleQuery, 'includeItemTypes'> = {};
  if (query.filters?.length) out.filters = query.filters;
  if (query.genreIds?.length) out.genreIds = query.genreIds;
  if (query.years?.length) out.years = query.years;
  if (query.officialRatings?.length)
    out.officialRatings = query.officialRatings;
  if (query.is4K) out.is4K = true;
  if (query.isHD) out.isHD = true;
  if (query.hasSubtitles) out.hasSubtitles = true;
  return out;
};

/**
 * The filters an episode answers for itself: watched, picture quality and
 * subtitles. Genre, year, rating and favorite belong to the show.
 */
const episodeFilters = (filters: Omit<ShuffleQuery, 'includeItemTypes'>) => {
  const out: Omit<ShuffleQuery, 'includeItemTypes'> = {};
  const watched = filters.filters?.filter((name) => name !== 'IsFavorite');
  if (watched?.length) out.filters = watched;
  if (filters.is4K) out.is4K = true;
  if (filters.isHD) out.isHD = true;
  if (filters.hasSubtitles) out.hasSubtitles = true;
  return out;
};

const byShow = (filters: Omit<ShuffleQuery, 'includeItemTypes'>) =>
  Boolean(
    filters.genreIds?.length ||
      filters.years?.length ||
      filters.officialRatings?.length ||
      filters.filters?.includes('IsFavorite'),
  );

/**
 * What a library page's Shuffle plays: the titles the grid is browsing --
 * its library or every visible one, with its filters but not its search or
 * sort -- as items a player can play. Movies play as themselves, shows as
 * their episodes.
 */
export const shufflePools = ({
  libraryId,
  libraryType,
  scope,
  scopeParents,
  filterQuery,
}: {
  libraryId?: string;
  libraryType?: string;
  scope?: LibraryScope;
  /** A cross-library view's visible libraries, or null for one request. */
  scopeParents: string[] | null;
  filterQuery: Partial<GetItemsOptions>;
}): ShufflePool[] => {
  const filters = filtersOf(filterQuery);
  const type = libraryType?.toLowerCase();
  const parents: Array<string | undefined> = scope
    ? scopeParents ?? [undefined]
    : [libraryId];
  const types: Array<'Movie' | 'Series'> | null = scope
    ? scope.itemTypes
    : type === 'movies'
    ? ['Movie']
    : type === 'tvshows'
    ? ['Series']
    : null;

  if (types === null) {
    return parents.map((parentId) => ({
      kind: 'titles',
      parentId,
      query: {includeItemTypes: PLAYABLE, ...filters},
    }));
  }
  const movies = types.includes('Movie');
  const shows = types.includes('Series');
  return parents.flatMap((parentId): ShufflePool[] => {
    if (!shows || !byShow(filters)) {
      const playable = [movies && 'Movie', shows && 'Episode'].filter(Boolean);
      return [
        {
          kind: 'titles',
          parentId,
          query: {includeItemTypes: playable.join(','), ...filters},
        },
      ];
    }
    const series: ShufflePool = {
      kind: 'series',
      parentId,
      seriesQuery: {includeItemTypes: 'Series', ...filters},
      episodeQuery: {includeItemTypes: 'Episode', ...episodeFilters(filters)},
    };
    return movies
      ? [
          {
            kind: 'titles',
            parentId,
            query: {includeItemTypes: 'Movie', ...filters},
          },
          series,
        ]
      : [series];
  });
};
