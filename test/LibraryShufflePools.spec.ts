/**
 * What a library's shuffle draws from: the titles the grid is browsing, as
 * playable items. Shows are played as their episodes.
 */
import {
  canShuffleLibrary,
  shufflePools,
} from '../src/screens/LibraryScreen/shufflePools';
import {
  EMPTY_FILTERS,
  toItemsQuery,
  type LibraryFilters,
} from '../src/screens/LibraryScreen/libraryQuery';

const filterQuery = (filters: Partial<LibraryFilters> = {}) => {
  const query = toItemsQuery('name', true, {...EMPTY_FILTERS, ...filters});
  delete query.sortBy;
  delete query.sortDescending;
  return query;
};

describe('canShuffleLibrary', () => {
  it('offers it on video libraries and cross-library views', () => {
    for (const type of ['movies', 'tvshows', 'musicvideos', 'homevideos']) {
      expect(canShuffleLibrary(type)).toBe(true);
    }
    expect(canShuffleLibrary(undefined)).toBe(true);
    expect(
      canShuffleLibrary(undefined, {
        kind: 'all',
        itemTypes: ['Movie', 'Series'],
        title: 'Sample Favorites',
      }),
    ).toBe(true);
  });

  it('leaves it off music, which has its own shuffle', () => {
    expect(canShuffleLibrary('music')).toBe(false);
    expect(canShuffleLibrary('Music')).toBe(false);
  });
});

describe('shufflePools', () => {
  it('plays a movie library as its movies, with the filters on', () => {
    expect(
      shufflePools({
        libraryId: 'L1',
        libraryType: 'movies',
        scopeParents: null,
        filterQuery: filterQuery({watched: 'unwatched', genreIds: ['g1']}),
      }),
    ).toEqual([
      {
        kind: 'titles',
        parentId: 'L1',
        query: {
          includeItemTypes: 'Movie',
          filters: ['IsUnplayed'],
          genreIds: ['g1'],
        },
      },
    ]);
  });

  it('plays a music video or unknown library as every playable title in it', () => {
    for (const libraryType of ['musicvideos', 'homevideos', undefined]) {
      expect(
        shufflePools({
          libraryId: 'L9',
          libraryType,
          scopeParents: null,
          filterQuery: filterQuery(),
        }),
      ).toEqual([
        {
          kind: 'titles',
          parentId: 'L9',
          query: {includeItemTypes: 'Movie,Episode,MusicVideo,Video'},
        },
      ]);
    }
  });

  it('plays a shows library as its episodes', () => {
    expect(
      shufflePools({
        libraryId: 'L3',
        libraryType: 'tvshows',
        scopeParents: null,
        filterQuery: filterQuery({watched: 'unwatched', quality: 'hd'}),
      }),
    ).toEqual([
      {
        kind: 'titles',
        parentId: 'L3',
        query: {
          includeItemTypes: 'Episode',
          filters: ['IsUnplayed'],
          isHD: true,
        },
      },
    ]);
  });

  it('picks the shows first when a filter belongs to the show, not its episodes', () => {
    expect(
      shufflePools({
        libraryId: 'L3',
        libraryType: 'tvshows',
        scopeParents: null,
        filterQuery: filterQuery({genreIds: ['g1'], watched: 'unwatched'}),
      }),
    ).toEqual([
      {
        kind: 'series',
        parentId: 'L3',
        seriesQuery: {
          includeItemTypes: 'Series',
          filters: ['IsUnplayed'],
          genreIds: ['g1'],
        },
        episodeQuery: {includeItemTypes: 'Episode', filters: ['IsUnplayed']},
      },
    ]);
  });

  it('plays Favorites as favorite movies and the episodes of favorite shows', () => {
    expect(
      shufflePools({
        scope: {kind: 'all', itemTypes: ['Movie', 'Series'], title: 'Fav'},
        scopeParents: ['L1', 'L3'],
        filterQuery: filterQuery({favorites: true}),
      }),
    ).toEqual(
      ['L1', 'L3'].flatMap((parentId) => [
        {
          kind: 'titles',
          parentId,
          query: {includeItemTypes: 'Movie', filters: ['IsFavorite']},
        },
        {
          kind: 'series',
          parentId,
          seriesQuery: {includeItemTypes: 'Series', filters: ['IsFavorite']},
          episodeQuery: {includeItemTypes: 'Episode'},
        },
      ]),
    );
  });

  it('asks every library at once when nothing is hidden', () => {
    expect(
      shufflePools({
        scope: {kind: 'all', itemTypes: ['Movie', 'Series'], title: 'All'},
        scopeParents: null,
        filterQuery: filterQuery(),
      }),
    ).toEqual([
      {
        kind: 'titles',
        parentId: undefined,
        query: {includeItemTypes: 'Movie,Episode'},
      },
    ]);
  });

  it('has nothing to draw from when every library is hidden', () => {
    expect(
      shufflePools({
        scope: {kind: 'all', itemTypes: ['Movie'], title: 'All'},
        scopeParents: [],
        filterQuery: filterQuery(),
      }),
    ).toEqual([]);
  });
});
