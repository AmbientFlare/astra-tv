/**
 * The request behind a library shuffle: ids only, from every folder of the
 * library, and only titles a player can play.
 */
jest.mock('../src/services/deviceIdentity', () => ({
  initializeDeviceIdentity: jest.fn(async () => 'test-installation'),
  getDeviceId: () => 'test-installation',
}));

import {getShuffleIds} from '../src/services/jellyfin';

const mockFetch = (body: unknown) => {
  const calls: string[] = [];
  global.fetch = jest.fn(async (url: string) => {
    calls.push(url);
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify(body),
    };
  }) as unknown as typeof fetch;
  return calls;
};

const paramsOf = (url: string) => new URL(url).searchParams;

afterEach(() => {
  jest.restoreAllMocks();
});

describe('getShuffleIds', () => {
  it('asks for ids only, through every folder, in random order', async () => {
    const calls = mockFetch({Items: [], TotalRecordCount: 0});
    await getShuffleIds('https://example.test', 'token', 'user', 'lib-1', {
      includeItemTypes: 'Movie',
      limit: 20,
      random: true,
    });

    expect(calls).toHaveLength(1);
    const url = new URL(calls[0]);
    expect(url.pathname).toBe('/Users/user/Items');
    const params = paramsOf(calls[0]);
    expect(params.get('ParentId')).toBe('lib-1');
    expect(params.get('Recursive')).toBe('true');
    expect(params.get('IncludeItemTypes')).toBe('Movie');
    expect(params.get('SortBy')).toBe('Random');
    expect(params.get('Limit')).toBe('20');
    // Only what dedupe needs; no pictures, no watched state.
    expect(params.get('Fields')).toBe('ProviderIds');
    expect(params.get('EnableImages')).toBe('false');
    expect(params.get('EnableUserData')).toBe('false');
    expect(params.get('IsMissing')).toBe('false');
    expect(params.get('CollapseBoxSetItems')).toBe('false');
    expect(params.get('SearchTerm')).toBeNull();
  });

  it('leaves ParentId out when every library is asked at once', async () => {
    const calls = mockFetch({Items: [], TotalRecordCount: 0});
    await getShuffleIds('https://example.test', 'token', 'user', undefined, {
      includeItemTypes: 'Movie,Episode',
      limit: 100,
      random: true,
    });
    expect(paramsOf(calls[0]).get('ParentId')).toBeNull();
    expect(paramsOf(calls[0]).get('IncludeItemTypes')).toBe('Movie,Episode');
  });

  it('passes the grid filters on and reads by name when not random', async () => {
    const calls = mockFetch({Items: [], TotalRecordCount: 0});
    await getShuffleIds('https://example.test', 'token', 'user', 'lib-1', {
      includeItemTypes: 'MusicVideo',
      limit: 500,
      startIndex: 1000,
      random: false,
      filters: ['IsUnplayed'],
      genreIds: ['g1', 'g2'],
      years: [1990, 1991],
      officialRatings: ['PG'],
      is4K: true,
      hasSubtitles: true,
    });
    const params = paramsOf(calls[0]);
    expect(params.get('SortBy')).toBe('SortName');
    expect(params.get('StartIndex')).toBe('1000');
    expect(params.get('Filters')).toBe('IsUnplayed');
    expect(params.get('GenreIds')).toBe('g1|g2');
    expect(params.get('Years')).toBe('1990,1991');
    expect(params.get('OfficialRatings')).toBe('PG');
    expect(params.get('Is4K')).toBe('true');
    expect(params.get('HasSubtitles')).toBe('true');
  });

  it('returns the few fields dedupe reads, and the total', async () => {
    mockFetch({
      TotalRecordCount: 7,
      Items: [
        {
          Id: 'm1',
          Name: 'Sample Movie',
          Type: 'Movie',
          ProductionYear: 2001,
          LocationType: 'Remote',
          ProviderIds: {Tmdb: '42'},
        },
      ],
    });
    const page = await getShuffleIds(
      'https://example.test',
      'token',
      'user',
      'lib-1',
      {includeItemTypes: 'Movie', limit: 20, random: true},
    );
    expect(page.totalRecordCount).toBe(7);
    expect(page.items).toEqual([
      {
        id: 'm1',
        name: 'Sample Movie',
        type: 'Movie',
        productionYear: 2001,
        locationType: 'Remote',
        providerIds: {Tmdb: '42'},
      },
    ]);
  });
  it("keeps an episode's show, so a read-through can tell whose it is", async () => {
    mockFetch({
      TotalRecordCount: 1,
      Items: [
        {
          Id: 'e1',
          Name: 'Sample Episode',
          Type: 'Episode',
          SeriesId: 's1',
        },
      ],
    });
    const page = await getShuffleIds(
      'https://example.test',
      'token',
      'user',
      'lib-1',
      {includeItemTypes: 'Episode', limit: 500, random: false},
    );
    expect(page.items[0]).toMatchObject({id: 'e1', seriesId: 's1'});
  });
});
