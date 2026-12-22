/**
 * The Genres page's data: which genres there are, how many titles each
 * holds, the picture on each tile, and the library a tile opens. Every name
 * here is invented.
 */
import {getVideoGenres} from '../src/services/jellyfin';
import type {JellyfinLibrary} from '../src/services/jellyfin';
import {genresAcrossLibraries} from '../src/services/jellyfin/libraryScope';
import {
  genreLibraryEntry,
  GENRE_FILL_IN_LIMIT,
  genreScope,
  loadGenreTiles,
  pictureFromSample,
} from '../src/screens/GenresScreen/genreData';
import {videoScopeParentIds} from '../src/screens/LibraryScreen/libraryScope';
import {sessionKey} from '../src/screens/LibraryScreen/libraryQuery';
import {favoritesScope} from '../src/screens/HomeScreen/rowStrip';
import {railIdForRoute} from '../src/navigation/shellFocus';

const profile = {
  accessToken: 'token-1',
  id: 'server:user',
  lastUsed: 1,
  name: 'Sample Server',
  serverType: 'jellyfin' as const,
  serverUrl: 'http://media.invalid',
  userId: 'user-1',
};

type Route = (url: URL) => unknown;

/** Answers each request by path; records every URL asked for. */
const serve = (route: Route) => {
  const urls: URL[] = [];
  const fetchMock = jest.fn(async (input: string) => {
    const url = new URL(input);
    urls.push(url);
    const body = route(url);
    return {
      ok: true,
      status: 200,
      json: async () => body,
      text: async () => JSON.stringify(body),
    };
  });
  (global as {fetch?: unknown}).fetch = fetchMock;
  return urls;
};

const param = (url: URL, name: string) => url.searchParams.get(name);

describe('getVideoGenres', () => {
  it('asks for the movie and show genres of every library, with counts', async () => {
    const urls = serve(() => ({
      Items: [
        {Id: 'g1', Name: 'Invented Genre', MovieCount: 3, SeriesCount: 2},
        {
          Id: 'g2',
          Name: 'Other Genre',
          ChildCount: 4,
          BackdropImageTags: ['tag-1'],
        },
        {Id: 'g3', Name: 'Uncounted Genre'},
      ],
    }));
    const genres = await getVideoGenres(
      profile.serverUrl,
      profile.accessToken,
      profile.userId,
    );
    expect(urls).toHaveLength(1);
    const url = urls[0];
    expect(url.pathname).toBe('/Genres');
    expect(param(url, 'ParentId')).toBeNull();
    expect(param(url, 'UserId')).toBe('user-1');
    expect(param(url, 'IncludeItemTypes')).toBe('Movie,Series');
    expect(param(url, 'Recursive')).toBe('true');
    expect(param(url, 'Fields')).toBe('ItemCounts');
    expect(param(url, 'EnableImageTypes')).toBe('Backdrop');
    expect(genres.map(({name, count}) => [name, count])).toEqual([
      ['Invented Genre', 5],
      ['Other Genre', 4],
      ['Uncounted Genre', undefined],
    ]);
    expect(genres[0].backdropUrl).toBeUndefined();
    expect(genres[1].backdropUrl).toContain('/Items/g2/Images/Backdrop/0');
    expect(genres[1].backdropUrl).toContain('tag=tag-1');
  });

  it('under one library, asks for no counts and keeps none', async () => {
    // The server counts a genre across every library the viewer has, hidden
    // ones included, whatever the parent; per library it would overcount.
    const urls = serve(() => ({
      Items: [{Id: 'g1', Name: 'Invented Genre', MovieCount: 9}],
    }));
    const genres = await getVideoGenres(
      profile.serverUrl,
      'token-1',
      'user-1',
      'lib-a',
    );
    expect(param(urls[0], 'ParentId')).toBe('lib-a');
    expect(param(urls[0], 'Fields')).toBeNull();
    expect(genres[0].count).toBeUndefined();
  });
});

describe('genresAcrossLibraries', () => {
  it('merges the same genre from two libraries, by name in any case', async () => {
    const fetch = jest.fn(async (parentId?: string) =>
      parentId === 'lib-a'
        ? [
            {id: 'g1', name: 'Invented Genre', count: 3},
            {id: 'g2', name: 'Zeta Genre', count: 1},
          ]
        : [
            {id: 'g1b', name: 'invented genre', count: 2},
            {id: 'g3', name: 'Alpha Genre', count: 4},
          ],
    );
    const genres = await genresAcrossLibraries(['lib-a', 'lib-b'], fetch);
    expect(fetch.mock.calls).toEqual([['lib-a'], ['lib-b']]);
    expect(genres).toEqual([
      {name: 'Alpha Genre', ids: ['g3'], count: 4, parentIds: ['lib-b']},
      {
        name: 'Invented Genre',
        ids: ['g1', 'g1b'],
        count: 5,
        parentIds: ['lib-a', 'lib-b'],
      },
      {name: 'Zeta Genre', ids: ['g2'], count: 1, parentIds: ['lib-a']},
    ]);
  });

  it('hides a genre with no titles, and keeps one whose count is unknown', async () => {
    const genres = await genresAcrossLibraries(null, async () => [
      {id: 'g1', name: 'Empty Genre', count: 0},
      {id: 'g2', name: 'Unknown Genre'},
    ]);
    expect(genres.map(({name}) => name)).toEqual(['Unknown Genre']);
  });

  it('keeps the libraries that answered when one fails', async () => {
    const genres = await genresAcrossLibraries(
      ['lib-a', 'lib-b'],
      async (id) => {
        if (id === 'lib-a') {
          throw new Error('down');
        }
        return [{id: 'g1', name: 'Invented Genre', count: 1}];
      },
    );
    expect(genres.map(({name}) => name)).toEqual(['Invented Genre']);
  });

  it('fails when every library fails', async () => {
    await expect(
      genresAcrossLibraries(['lib-a'], async () => {
        throw new Error('down');
      }),
    ).rejects.toThrow('down');
  });
});

describe('hidden libraries', () => {
  const libraries: JellyfinLibrary[] = [
    {id: 'lib-a', name: 'Sample Films', type: 'movies'},
    {id: 'lib-b', name: 'Sample Shows', type: 'tvshows'},
    {id: 'lib-hidden', name: 'Hidden Films', type: 'movies'},
    {id: 'lib-music', name: 'Sample Songs', type: 'music'},
  ];

  it('scopes the genre pages to the visible movie and show libraries', () => {
    expect(videoScopeParentIds(libraries, ['lib-hidden'])).toEqual([
      'lib-a',
      'lib-b',
    ]);
    expect(videoScopeParentIds(libraries, [])).toBeNull();
  });

  it('never asks a hidden library for genres, counts, titles or pictures', async () => {
    const urls = serve((url) => {
      if (url.pathname === '/Genres') {
        return {
          Items:
            param(url, 'ParentId') === 'lib-hidden'
              ? [{Id: 'gh', Name: 'Hidden Genre', MovieCount: 9}]
              : [{Id: 'g1', Name: 'Invented Genre', MovieCount: 2}],
        };
      }
      return {Items: [], TotalRecordCount: 0};
    });
    const tiles = await loadGenreTiles(
      profile,
      videoScopeParentIds(libraries, ['lib-hidden']),
    );
    // No count: per library the server would count the hidden one too.
    expect(tiles.map(({name, count}) => [name, count])).toEqual([
      ['Invented Genre', undefined],
    ]);
    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) {
      expect(['lib-a', 'lib-b']).toContain(param(url, 'ParentId'));
    }
  });
});

describe('tile pictures', () => {
  const genre = (name: string, extra = {}) => ({
    name,
    ids: [`id-${name}`],
    count: 1,
    parentIds: [],
    ...extra,
  });

  it('takes a picture from a title in the genre, a different one per genre where it can', () => {
    const pictures = pictureFromSample(
      [genre('Invented Genre'), genre('Other Genre')],
      [
        {
          id: 't1',
          name: 'Sample Movie',
          type: 'Movie',
          genres: ['invented genre', 'Other Genre'],
          backdropUrl: 'http://media.invalid/t1',
        },
        {
          id: 't2',
          name: 'Sample Show',
          type: 'Series',
          genres: ['Other Genre'],
          backdropUrl: 'http://media.invalid/t2',
        },
        {
          id: 't3',
          name: 'No Picture',
          type: 'Movie',
          genres: ['Invented Genre'],
        },
      ],
    );
    expect(pictures.get('invented genre')).toBe('http://media.invalid/t1');
    expect(pictures.get('other genre')).toBe('http://media.invalid/t2');
  });

  it("uses the genre's own backdrop first, then a sample title, then asks per genre", async () => {
    const urls = serve((url) => {
      if (url.pathname === '/Genres') {
        return {
          Items: [
            {
              Id: 'g1',
              Name: 'Own Picture',
              ChildCount: 1,
              BackdropImageTags: ['own'],
            },
            {Id: 'g2', Name: 'Sampled Genre', ChildCount: 1},
            {Id: 'g3', Name: 'Rare Genre', ChildCount: 1},
          ],
        };
      }
      if (param(url, 'GenreIds') === 'g3') {
        return {
          Items: [
            {
              Id: 'r1',
              Name: 'Rare Movie',
              Type: 'Movie',
              BackdropImageTags: ['r'],
            },
          ],
          TotalRecordCount: 1,
        };
      }
      return {
        Items: [
          {
            Id: 's1',
            Name: 'Sample Movie',
            Type: 'Movie',
            Genres: ['Sampled Genre'],
            BackdropImageTags: ['s'],
          },
        ],
        TotalRecordCount: 1,
      };
    });
    const tiles = await loadGenreTiles(profile, null);
    const picture = (name: string) =>
      tiles.find((tile) => tile.name === name)?.pictureUrl ?? '';
    expect(picture('Own Picture')).toContain('/Items/g1/Images/Backdrop');
    expect(picture('Sampled Genre')).toContain('/Items/s1/Images/Backdrop');
    expect(picture('Rare Genre')).toContain('/Items/r1/Images/Backdrop');
    // One genre list, one sample, one ask for the genre the sample missed.
    expect(urls).toHaveLength(3);
    const sample = urls[1];
    expect(param(sample, 'IncludeItemTypes')).toBe('Movie,Series');
    expect(param(sample, 'GenreIds')).toBeNull();
    const fillIn = urls[2];
    expect(param(fillIn, 'GenreIds')).toBe('g3');
    expect(param(fillIn, 'IncludeItemTypes')).toBe('Movie,Series');
  });

  it('asks per genre for a bounded number of genres', async () => {
    const many = Array.from({length: GENRE_FILL_IN_LIMIT + 10}, (_, i) => ({
      Id: `g${i}`,
      Name: `Invented Genre ${String(i).padStart(2, '0')}`,
      ChildCount: 1,
    }));
    const urls = serve((url) =>
      url.pathname === '/Genres'
        ? {Items: many}
        : {Items: [], TotalRecordCount: 0},
    );
    const tiles = await loadGenreTiles(profile, null);
    expect(tiles).toHaveLength(many.length);
    expect(urls.filter((url) => param(url, 'GenreIds'))).toHaveLength(
      GENRE_FILL_IN_LIMIT,
    );
  });
});

describe('a genre tile opens its library', () => {
  it('opens movies and shows from every visible library, filtered to the genre and titled with it', () => {
    const entry = genreLibraryEntry({
      name: 'Invented Genre',
      ids: ['g1', 'g1b'],
      count: 5,
      parentIds: [],
    });
    expect(entry.library).toEqual(genreScope('Invented Genre'));
    expect(entry.library).toMatchObject({
      kind: 'all',
      itemTypes: ['Movie', 'Series'],
      title: 'Invented Genre',
    });
    expect(entry.initialFilters).toEqual({genreIds: ['g1', 'g1b']});
  });

  it('keeps its own remembered grid, apart from Favorites', () => {
    const favorites = favoritesScope();
    expect(sessionKey(undefined, genreScope(favorites.title))).not.toBe(
      sessionKey(undefined, favorites),
    );
  });

  it('keeps Genres lit on the rail', () => {
    expect(railIdForRoute('library', {scope: 'genres'})).toBe('genres');
  });
});
