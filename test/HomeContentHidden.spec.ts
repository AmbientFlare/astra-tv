import {renderHook, waitFor} from '@testing-library/react-native';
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

jest.mock('../src/services/jellyfin', () => ({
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
  expect(getLatestItemsInLibrary).not.toHaveBeenCalled();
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
  expect(jest.mocked(getLatestItemsInLibrary).mock.calls[0][3]).toBe('L4');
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
});
