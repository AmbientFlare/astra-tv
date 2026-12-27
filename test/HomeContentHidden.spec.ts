import {act, renderHook, waitFor} from '@testing-library/react-native';
import {getRandomTitles} from '../src/services/jellyfin/itemCollections';
import {useHomeContent} from '../src/screens/HomeScreen/useHomeContent';
import {
  getItems,
  getLatestItems,
  getLatestItemsInLibrary,
  getNextUp,
  getResumeItems,
  JellyfinLibrary,
} from '../src/services/jellyfin';
import type {HomeRowSetting, ServerProfile} from '../src/services/storage';

jest.mock('../src/services/jellyfin/itemCollections', () => ({
  ...jest.requireActual('../src/services/jellyfin/itemCollections'),
  getRandomTitles: jest.fn(async () => []),
}));

jest.mock('../src/services/jellyfin', () => ({
  ...jest.requireActual('../src/services/jellyfin'),
  getItems: jest.fn(async () => []),
  getItemDetails: jest.fn(),
  getLatestItems: jest.fn(async () => []),
  getLatestItemsInLibrary: jest.fn(async () => []),
  getNextUp: jest.fn(async () => []),
  getResumeItems: jest.fn(async () => []),
}));

const profile: ServerProfile = {
  id: 'sample-profile',
  name: 'Sample Server',
  serverType: 'jellyfin',
  serverUrl: 'https://example.test',
  userId: 'sample-user',
  accessToken: 'sample-token',
  lastUsed: 0,
};

const libraries: JellyfinLibrary[] = [
  {id: 'L1', name: 'Films', type: 'movies'},
  {id: 'L2', name: 'Private', type: 'movies'},
  {id: 'L3', name: 'Shows', type: 'tvshows'},
  {id: 'L4', name: 'Home Videos', type: 'homevideos'},
];

const settings: HomeRowSetting[] = [
  {id: 'continue', visible: true},
  {id: 'latestMovies', visible: true},
  {id: 'favorites', visible: true},
  {id: 'lib:L4', visible: true},
];
const noHomeRows: HomeRowSetting[] = [];

const lastArg = (calls: unknown[][]) => calls.map((call) => call.at(-1));

beforeEach(() => jest.clearAllMocks());

it('asks each visible library when one is hidden and builds no hidden rows', async () => {
  jest
    .mocked(getLatestItems)
    .mockImplementation(async (_u, _t, _id, _types, parentId) =>
      parentId === 'L1'
        ? [{id: 'film', name: 'Sample Film', type: 'Movie'}]
        : [],
    );
  const {result} = renderHook(() =>
    useHomeContent(profile, settings, libraries, false, 'en', ['L2', 'L4']),
  );
  await waitFor(() => expect(result.current.isLoading).toBe(false));

  expect(lastArg(jest.mocked(getResumeItems).mock.calls)).toEqual(['L1', 'L3']);
  expect(lastArg(jest.mocked(getNextUp).mock.calls)).toEqual(['L1', 'L3']);
  expect(lastArg(jest.mocked(getLatestItems).mock.calls)).toEqual(['L1']);
  expect(jest.mocked(getItems).mock.calls.map((call) => call[2])).toEqual([
    'L1',
    'L3',
  ]);
  expect(
    jest.mocked(getLatestItemsInLibrary).mock.calls.map((call) => call[3]),
  ).toEqual(['L1', 'L3']);
  expect(result.current.rows.map(({id}) => id)).not.toContain('lib:L4');
  expect(
    result.current.rows.find(({id}) => id === 'latestMovies')?.items,
  ).toEqual([{id: 'film', name: 'Sample Film', type: 'Movie'}]);
});

it('makes one request per row with no parent when nothing is hidden', async () => {
  const {result} = renderHook(() =>
    useHomeContent(profile, settings, libraries, false, 'en', []),
  );
  await waitFor(() => expect(result.current.isLoading).toBe(false));

  expect(lastArg(jest.mocked(getResumeItems).mock.calls)).toEqual([undefined]);
  expect(lastArg(jest.mocked(getLatestItems).mock.calls)).toEqual([undefined]);
  expect(jest.mocked(getItems).mock.calls.map((call) => call[2])).toEqual(['']);
  expect(
    jest.mocked(getLatestItemsInLibrary).mock.calls.map((call) => call[3]),
  ).toEqual(['L1', 'L2', 'L3', 'L4']);
});

it('honors the server-specific Home library selection for individual rows', async () => {
  const {result} = renderHook(() =>
    useHomeContent(profile, settings, libraries, false, 'en', [], true, [
      'L2',
      'L4',
    ]),
  );
  await waitFor(() => expect(result.current.isLoading).toBe(false));
  await waitFor(() => expect(getLatestItemsInLibrary).toHaveBeenCalledTimes(2));

  expect(
    jest.mocked(getLatestItemsInLibrary).mock.calls.map((call) => call[3]),
  ).toEqual(['L1', 'L3']);
  expect(result.current.rows.map(({id}) => id)).not.toContain('lib:L2');
  expect(result.current.rows.map(({id}) => id)).not.toContain('lib:L4');
});

it('builds named rows for selected movie, show and collection libraries, skips empty results and dedupes items', async () => {
  const rowLibraries = [
    ...libraries.slice(0, 3),
    {id: 'L4', name: 'Collections', type: 'boxsets'},
  ];
  jest
    .mocked(getLatestItemsInLibrary)
    .mockImplementation(async (_u, _t, _user, id) =>
      id === 'L1'
        ? [
            {id: 'same', name: 'Film', type: 'Movie'},
            {id: 'same', name: 'Film duplicate', type: 'Movie'},
          ]
        : id === 'L3'
        ? [{id: 'show', name: 'Episode', type: 'Episode'}]
        : id === 'L4'
        ? [{id: 'set', name: 'Collection', type: 'BoxSet'}]
        : [],
    );
  const {result} = renderHook(() =>
    useHomeContent(
      profile,
      noHomeRows,
      rowLibraries,
      false,
      'en',
      [],
      true,
      [],
      true,
    ),
  );
  await waitFor(() => expect(result.current.isLoading).toBe(false));
  await waitFor(() =>
    expect(result.current.rows.map(({id}) => id)).toContain('lib:L3'),
  );

  expect(result.current.rows.map(({id}) => id)).toEqual([
    'lib:L1',
    'lib:L3',
    'lib:L4',
  ]);
  expect(result.current.rows.find(({id}) => id === 'lib:L1')?.items).toEqual([
    {id: 'same', name: 'Film', type: 'Movie'},
  ]);
  expect(result.current.rows.find(({id}) => id === 'lib:L3')?.title).toBe(
    'Latest in Shows',
  );
});

it('bounds library row requests and does not keep Home loading for them', async () => {
  const manyLibraries = Array.from({length: 7}, (_, index) => ({
    id: `L${index}`,
    name: `Films ${index}`,
    type: 'movies',
  }));
  const pending: Array<() => void> = [];
  let inFlight = 0;
  let peak = 0;
  jest.mocked(getLatestItemsInLibrary).mockImplementation(
    () =>
      new Promise((resolve) => {
        inFlight += 1;
        peak = Math.max(peak, inFlight);
        pending.push(() => {
          inFlight -= 1;
          resolve([
            {id: `item-${pending.length}`, name: 'Film', type: 'Movie'},
          ]);
        });
      }),
  );

  const {result} = renderHook(() =>
    useHomeContent(
      profile,
      noHomeRows,
      manyLibraries,
      false,
      'en',
      [],
      true,
      [],
      true,
    ),
  );
  await waitFor(() => expect(getLatestItemsInLibrary).toHaveBeenCalledTimes(4));
  await waitFor(() => expect(result.current.isLoading).toBe(false));
  expect(peak).toBe(4);

  await act(async () => {
    pending.splice(0, 4).forEach((resolve) => resolve());
  });
  await waitFor(() => expect(getLatestItemsInLibrary).toHaveBeenCalledTimes(7));
  await act(async () => {
    pending.splice(0).forEach((resolve) => resolve());
  });
  await waitFor(() =>
    expect(result.current.rows.map(({id}) => id)).toHaveLength(7),
  );
});

it('asks nothing without a parent when the library list failed and one is hidden', async () => {
  // A failed library list still counts as ready, with no libraries in it.
  const {result} = renderHook(() =>
    useHomeContent(profile, settings, [], false, 'en', ['L2'], true),
  );
  await waitFor(() => expect(result.current.isLoading).toBe(false));

  expect(lastArg(jest.mocked(getResumeItems).mock.calls)).not.toContain(
    undefined,
  );
  expect(lastArg(jest.mocked(getLatestItems).mock.calls)).not.toContain(
    undefined,
  );
  expect(lastArg(jest.mocked(getNextUp).mock.calls)).not.toContain(undefined);
  expect(jest.mocked(getItems).mock.calls.map((call) => call[2])).not.toContain(
    '',
  );
});

describe('the Latest Music row', () => {
  const music: JellyfinLibrary = {id: 'M', name: 'Music', type: 'music'};
  const withMusic = [...libraries, music];
  const musicSettings: HomeRowSetting[] = [
    {id: 'latestShows', visible: true},
    {id: 'latestMusic', visible: true},
    {id: 'lib:M', visible: true},
  ];
  const albumCalls = () =>
    jest
      .mocked(getLatestItems)
      .mock.calls.filter((call) => call[3] === 'MusicAlbum');

  it('loads albums when a music library is visible', async () => {
    jest
      .mocked(getLatestItems)
      .mockImplementation(async (_u, _t, _id, types) =>
        types === 'MusicAlbum'
          ? [{id: 'album', name: 'Sample Album', type: 'MusicAlbum'}]
          : [],
      );
    const {result} = renderHook(() =>
      useHomeContent(profile, musicSettings, withMusic, false, 'en', []),
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(albumCalls()).toHaveLength(1);
    expect(
      result.current.rows.find(({id}) => id === 'latestMusic'),
    ).toMatchObject({shape: 'square'});
  });

  it('asks nothing for albums when the music library is hidden', async () => {
    const {result} = renderHook(() =>
      useHomeContent(profile, musicSettings, withMusic, false, 'en', ['M']),
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(albumCalls()).toHaveLength(0);
    expect(
      jest.mocked(getLatestItemsInLibrary).mock.calls.map((call) => call[3]),
    ).not.toContain('M');
    expect(result.current.rows.map(({id}) => id)).not.toContain('latestMusic');
    expect(result.current.rows.map(({id}) => id)).not.toContain('lib:M');
  });

  it('asks nothing for albums when there is no music library', async () => {
    const {result} = renderHook(() =>
      useHomeContent(profile, musicSettings, libraries, false, 'en', []),
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(albumCalls()).toHaveLength(0);
  });

  it('does not load aggregate or per-library music rows when music is disabled', async () => {
    const {result} = renderHook(() =>
      useHomeContent(
        profile,
        musicSettings,
        withMusic,
        false,
        'en',
        [],
        true,
        [],
        false,
      ),
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(albumCalls()).toHaveLength(0);
    expect(
      jest.mocked(getLatestItemsInLibrary).mock.calls.map((call) => call[3]),
    ).not.toContain('M');
    expect(result.current.rows.map(({id}) => id)).not.toContain('latestMusic');
    expect(result.current.rows.map(({id}) => id)).not.toContain('lib:M');
  });
});

it('invalidates hero art when either library exclusion changes', async () => {
  const viewer = {...profile, id: 'hero-visibility'};
  const fetch = jest.mocked(getRandomTitles);
  fetch.mockImplementation(async (_url, _token, _user, id, type) => [
    {id, name: id, type, backdropUrl: `https://example.test/${id}`},
  ]);
  const {result, rerender} = renderHook(
    ({hidden, rows}: {hidden: string[]; rows: string[]}) =>
      useHomeContent(
        viewer,
        settings,
        libraries,
        false,
        'en',
        hidden,
        true,
        rows,
      ),
    {initialProps: {hidden: ['L2'], rows: ['L3']}},
  );
  const titles = () => result.current.heroItems?.map(({id}) => id).sort();
  await waitFor(() => expect(titles()).toEqual(['L1']));
  rerender({hidden: ['L2'], rows: ['L1']});
  await waitFor(() => expect(titles()).toEqual(['L3']));
  rerender({hidden: ['L3'], rows: ['L1']});
  await waitFor(() => expect(titles()).toEqual(['L2']));
  expect(fetch.mock.calls.map((call) => call[3])).toEqual(['L1', 'L3', 'L2']);
});

describe('Next Up', () => {
  const resumed = {id: 'half', name: 'Half seen', type: 'Movie'};
  const next = {id: 'next', name: 'Next episode', type: 'Episode'};
  const rowsWith = async (nextUp: boolean) => {
    jest.mocked(getResumeItems).mockResolvedValue([resumed]);
    // The server can list a part-watched episode in both answers.
    jest.mocked(getNextUp).mockResolvedValue([next, resumed]);
    const homeRows: HomeRowSetting[] = [
      {id: 'continue', visible: true},
      {id: 'nextUp', visible: nextUp},
    ];
    const {result} = renderHook(() =>
      useHomeContent(profile, homeRows, [], false, 'en', []),
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.nextUpIds).toEqual(new Set(['next']));
    return result.current.rows.map(({id, title, items}) => [
      id,
      title,
      items.map((item) => item.id),
    ]);
  };

  it('shares the Continue Watching row, which is named for both', async () => {
    expect(await rowsWith(false)).toEqual([
      ['continue', 'Continue Watching & Next Up', ['half', 'next']],
    ]);
  });

  it('is a row of its own when turned on (#144)', async () => {
    expect(await rowsWith(true)).toEqual([
      ['continue', 'Continue Watching', ['half']],
      ['nextUp', 'Next Up', ['next']],
    ]);
  });
});
