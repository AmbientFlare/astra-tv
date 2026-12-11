import {getItems, getLibraryFilterValues} from '../src/services/jellyfin';

const respond = (body: unknown) => {
  const fetchMock = jest.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => body,
    text: async () => JSON.stringify(body),
  });
  (global as {fetch?: unknown}).fetch = fetchMock;
  return fetchMock;
};

const requestedUrl = (fetchMock: jest.Mock) =>
  decodeURIComponent(String(fetchMock.mock.calls[0][0]));

describe('getItems filter params', () => {
  it('sends years, ratings, genres, HD and subtitles', async () => {
    const fetchMock = respond({Items: [], TotalRecordCount: 0});
    await getItems('http://server', 'token', 'lib', 'user', {
      years: [1990, 1991],
      officialRatings: ['PG', 'PG-13'],
      genreIds: ['a', 'b'],
      isHD: true,
      hasSubtitles: true,
    });
    const url = requestedUrl(fetchMock);
    expect(url).toContain('Years=1990,1991');
    expect(url).toContain('OfficialRatings=PG|PG-13');
    expect(url).toContain('GenreIds=a|b');
    expect(url).toContain('IsHD=true');
    expect(url).toContain('HasSubtitles=true');
  });
});

describe('getLibraryFilterValues', () => {
  it('derives decades newest first and keeps ratings in server order', async () => {
    const fetchMock = respond({
      Years: [1994, 2003, 2008, 2021],
      OfficialRatings: ['PG', 'R'],
    });
    const values = await getLibraryFilterValues(
      'http://server',
      'token',
      'user',
      'lib',
      'Movie',
    );
    expect(values).toEqual({ratings: ['PG', 'R'], decades: [2020, 2000, 1990]});
    const url = requestedUrl(fetchMock);
    expect(url).toContain('/Items/Filters');
    expect(url).toContain('ParentId=lib');
    expect(url).toContain('UserId=user');
  });

  it('returns no ratings when the server lists none', async () => {
    respond({Years: [1994]});
    expect(
      (await getLibraryFilterValues('http://server', 'token', 'user')).ratings,
    ).toEqual([]);
  });
});
