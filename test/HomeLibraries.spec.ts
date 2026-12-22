import {renderHook, waitFor} from '@testing-library/react-native';
import {useHomeContent} from '../src/screens/HomeScreen/useHomeContent';
import {loadHeroCandidates} from '../src/screens/HomeScreen/hero';
import {
  getLatestItems,
  getLatestItemsInLibrary,
  JellyfinLibrary,
} from '../src/services/jellyfin';
import {
  homeRowHiddenFor,
  musicLast,
  withHomeLibraries,
} from '../src/services/storage/homeLibraries';
import {
  DEFAULT_APPEARANCE,
  HomeRowSetting,
} from '../src/services/storage/appearance';
import type {ServerProfile} from '../src/services/storage';

jest.mock('../src/services/jellyfin', () => ({
  dedupeItems: jest.requireActual('../src/services/jellyfin/dedupe').dedupeItems,
  getItems: jest.fn(async () => []),
  getItemDetails: jest.fn(),
  getLatestItems: jest.fn(async () => []),
  getLatestItemsInLibrary: jest.fn(async () => []),
  getNextUp: jest.fn(async () => []),
  getResumeItems: jest.fn(async () => []),
}));

jest.mock('../src/screens/HomeScreen/hero', () => ({
  ...jest.requireActual('../src/screens/HomeScreen/hero'),
  loadHeroCandidates: jest.fn(async () => []),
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
  {id: 'L2', name: 'More Films', type: 'movies'},
  {id: 'L3', name: 'Shows', type: 'tvshows'},
  {id: 'L4', name: 'Home Videos', type: 'homevideos'},
];

const settings: HomeRowSetting[] = [
  {id: 'latestMovies', visible: true},
  {id: 'lib:L4', visible: true},
];

const parents = () =>
  jest.mocked(getLatestItems).mock.calls.map((call) => call.at(-1));

const run = (hidden: string[], rail: string[] = []) =>
  renderHook(() =>
    useHomeContent(
      profile,
      settings,
      libraries,
      false,
      'en',
      rail,
      true,
      hidden,
    ),
  );

beforeEach(() => jest.clearAllMocks());

describe('rowHiddenIds', () => {
  it('loads Latest movies only from the library left on', async () => {
    const {result} = run(['L2']);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(parents()).toEqual(['L1']);
  });

  it('omits Latest movies when every movie library is off', async () => {
    jest
      .mocked(getLatestItems)
      .mockResolvedValue([{id: 'x', name: 'X', type: 'Movie'}]);
    const {result} = run(['L1', 'L2']);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(parents()).toEqual([]);
    expect(result.current.rows.map(({id}) => id)).not.toContain('latestMovies');
  });

  it('builds no lib: row for a library that is off', async () => {
    const {result} = run(['L4']);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(
      jest.mocked(getLatestItemsInLibrary).mock.calls.map((call) => call[3]),
    ).toEqual(['L1', 'L2', 'L3']);
    expect(result.current.rows.map(({id}) => id)).not.toContain('lib:L4');
  });

  it('still builds the lib: row when it is not off', async () => {
    const {result} = run([]);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(
      jest.mocked(getLatestItemsInLibrary).mock.calls.map((call) => call[3]),
    ).toEqual(['L1', 'L2', 'L3', 'L4']);
  });

  it('excludes Home-hidden and rail-hidden libraries from hero candidates', async () => {
    const {result} = run(['L1', 'L2'], ['L3']);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(loadHeroCandidates).toHaveBeenCalledWith(profile, libraries, [
      'L3',
      'L1',
      'L2',
    ]);
  });

  it('reloads hero candidates when the Home library exclusions change', async () => {
    const {result, rerender} = renderHook(
      ({hidden}: {hidden: string[]}) =>
        useHomeContent(
          profile,
          settings,
          libraries,
          false,
          'en',
          [],
          true,
          hidden,
        ),
      {initialProps: {hidden: []}},
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(loadHeroCandidates).toHaveBeenCalledTimes(1);

    rerender({hidden: ['L1']});
    await waitFor(() => expect(loadHeroCandidates).toHaveBeenCalledTimes(2));
    expect(loadHeroCandidates).toHaveBeenLastCalledWith(profile, libraries, [
      'L1',
    ]);
  });
});

describe('homeLibraries prefs', () => {
  it('reads and writes the hidden ids per server', () => {
    expect(homeRowHiddenFor(DEFAULT_APPEARANCE, 'a')).toEqual([]);
    const patch = withHomeLibraries(DEFAULT_APPEARANCE, 'a', ['L1']);
    const prefs = {...DEFAULT_APPEARANCE, ...patch};
    expect(homeRowHiddenFor(prefs, 'a')).toEqual(['L1']);
    expect(homeRowHiddenFor(prefs, 'b')).toEqual([]);
  });
});

describe('musicLast', () => {
  it('moves latestMusic and music library rows to the end, otherwise stable', () => {
    const rows: HomeRowSetting[] = [
      {id: 'latestMusic', visible: true},
      {id: 'continue', visible: true},
      {id: 'lib:M1', visible: false},
      {id: 'lib:V1', visible: true},
      {id: 'favorites', visible: true},
    ];
    expect(musicLast(rows, ['M1']).map(({id}) => id)).toEqual([
      'continue',
      'lib:V1',
      'favorites',
      'latestMusic',
      'lib:M1',
    ]);
  });
});
