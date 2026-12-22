/**
 * The series page's data hook: seasons with the on-demand retry, the selected
 * season's episodes, the flat fallback, and the whole-series episode cache.
 */
import 'react-native';
import {act, renderHook} from '@testing-library/react-native';

import {useSeriesData} from '../src/screens/SeriesScreen/useSeriesData';
import {useStartEpisode} from '../src/screens/SeriesScreen/useSeriesFocus';
import {
  getEpisodes,
  getItemDetails,
  getSeasons,
  getSeriesNextUp,
  getSimilarItems,
  JellyfinMediaItem,
} from '../src/services/jellyfin';
import {ServerProfile} from '../src/services/storage';

jest.mock('../src/services/jellyfin', () => ({
  ...jest.requireActual('../src/services/jellyfin'),
  getEpisodes: jest.fn(),
  getItemDetails: jest.fn(),
  getSeasons: jest.fn(),
  getSeriesNextUp: jest.fn(),
  getSimilarItems: jest.fn(),
}));

const RETRY_MS = 1200;

const profile: ServerProfile = {
  id: 'server:user',
  name: 'Test Server',
  serverType: 'jellyfin',
  serverUrl: 'https://media.example.com',
  username: 'viewer',
  userId: 'user-1',
  accessToken: 'token-123',
  lastUsed: 0,
};

const item = (id: string, type: string, extra = {}) =>
  ({
    id,
    name: `Item ${id}`,
    type,
    seriesId: 'series-1',
    ...extra,
  } as JellyfinMediaItem);
const season = (id: string, childCount: number | null) =>
  item(id, 'Season', {childCount});
const episode = (id: string) => item(id, 'Episode');

const mockedSeasons = getSeasons as jest.MockedFunction<typeof getSeasons>;
const mockedEpisodes = getEpisodes as jest.MockedFunction<typeof getEpisodes>;
const mockedDetails = getItemDetails as jest.MockedFunction<
  typeof getItemDetails
>;
const mockedNextUp = getSeriesNextUp as jest.MockedFunction<
  typeof getSeriesNextUp
>;
const mockedSimilar = getSimilarItems as jest.MockedFunction<
  typeof getSimilarItems
>;

const settle = async () => {
  await act(async () => {
    for (let turn = 0; turn < 8; turn += 1) {
      await Promise.resolve();
    }
  });
};

const tick = async () => {
  await act(async () => {
    jest.advanceTimersByTime(RETRY_MS);
  });
  await settle();
};

const render = (initialSeasonId?: string) =>
  renderHook(() =>
    useSeriesData({
      seriesId: 'series-1',
      initialSeasonId,
      serverProfile: profile,
    }),
  );

beforeEach(() => {
  jest.resetAllMocks();
  jest.useFakeTimers({legacyFakeTimers: true});
  mockedDetails.mockResolvedValue(item('series-1', 'Series'));
  mockedSeasons.mockResolvedValue([]);
  mockedEpisodes.mockResolvedValue([]);
  mockedNextUp.mockResolvedValue(null);
  mockedSimilar.mockResolvedValue([]);
});

afterEach(() => {
  jest.useRealTimers();
});

describe('useSeriesData', () => {
  it('incomplete season list retries then fills in', async () => {
    mockedSeasons
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([season('s1', 6)]);
    mockedEpisodes.mockResolvedValue([episode('e1')]);

    const hook = render();
    await settle();
    expect(mockedSeasons).toHaveBeenCalledTimes(1);
    expect(hook.result.current.seasons).toEqual([]);

    await tick();

    expect(mockedSeasons).toHaveBeenCalledTimes(2);
    expect(hook.result.current.seasons.map((s) => s.id)).toEqual(['s1']);
    expect(hook.result.current.seasonId).toBe('s1');
    expect(hook.result.current.episodesState).toBe('ready');
    expect(hook.result.current.episodes.map((e) => e.id)).toEqual(['e1']);
  });

  it('stops after the capped retries', async () => {
    render();
    await settle();
    for (let round = 0; round < 10; round += 1) {
      await tick();
    }
    expect(mockedSeasons).toHaveBeenCalledTimes(3);
  });

  it("no seasons shows the series' episodes flat", async () => {
    mockedEpisodes.mockResolvedValue([episode('e1')]);

    const hook = render();
    await settle();
    for (let round = 0; round < 4; round += 1) {
      await tick();
    }

    expect(mockedEpisodes).toHaveBeenCalledWith(
      profile.serverUrl,
      profile.accessToken,
      profile.userId,
      'series-1',
    );
    expect(hook.result.current.episodes.map((e) => e.id)).toEqual(['e1']);
    expect(hook.result.current.episodesState).toBe('ready');
  });

  it('initialSeasonId selects that season', async () => {
    mockedSeasons.mockResolvedValue([season('s1', 8), season('s2', 8)]);

    const hook = render('s2');
    await settle();

    expect(hook.result.current.seasonId).toBe('s2');
    expect(mockedEpisodes).toHaveBeenCalledWith(
      profile.serverUrl,
      profile.accessToken,
      profile.userId,
      'series-1',
      's2',
    );

    await act(async () => hook.result.current.selectSeason('s1'));
    await settle();
    expect(hook.result.current.seasonId).toBe('s1');
  });

  it('allEpisodes fetches once and caches', async () => {
    mockedSeasons.mockResolvedValue([season('s1', 8)]);
    const hook = render();
    await settle();
    mockedEpisodes.mockClear();
    mockedEpisodes.mockResolvedValue([episode('e1'), episode('e2')]);

    let first: JellyfinMediaItem[] = [];
    let second: JellyfinMediaItem[] = [];
    await act(async () => {
      first = await hook.result.current.allEpisodes();
      second = await hook.result.current.allEpisodes();
    });

    expect(first.map((e) => e.id)).toEqual(['e1', 'e2']);
    expect(second).toBe(first);
    expect(mockedEpisodes).toHaveBeenCalledTimes(1);
    expect(mockedEpisodes).toHaveBeenCalledWith(
      profile.serverUrl,
      profile.accessToken,
      profile.userId,
      'series-1',
    );
  });

  it('patches reach the cached whole-series list', async () => {
    mockedSeasons.mockResolvedValue([season('s1', 8)]);
    const hook = render();
    await settle();
    mockedEpisodes.mockClear();
    mockedEpisodes.mockResolvedValue([episode('e1'), episode('e2')]);

    await act(async () => {
      await hook.result.current.allEpisodes();
    });
    // Marking a season patches its episodes one by one.
    act(() => {
      hook.result.current.patchEpisode('e1', {isPlayed: true});
      hook.result.current.patchEpisode('e2', {isFavorite: true});
    });
    let later: JellyfinMediaItem[] = [];
    await act(async () => {
      later = await hook.result.current.allEpisodes();
    });

    expect(later.map((e) => [e.id, e.isPlayed, e.isFavorite])).toEqual([
      ['e1', true, undefined],
      ['e2', undefined, true],
    ]);
    expect(mockedEpisodes).toHaveBeenCalledTimes(1);
  });

  it('a patch before the list is asked for leaves it to be fetched fresh', async () => {
    mockedSeasons.mockResolvedValue([season('s1', 8)]);
    const hook = render();
    await settle();
    act(() => {
      hook.result.current.patchEpisode('e1', {isPlayed: true});
    });
    mockedEpisodes.mockClear();
    mockedEpisodes.mockResolvedValue([episode('e1')]);

    await act(async () => {
      await hook.result.current.allEpisodes();
    });

    expect(mockedEpisodes).toHaveBeenCalledTimes(1);
  });

  it('failed episode load reports error and retry reloads', async () => {
    mockedSeasons.mockResolvedValue([season('s1', 8)]);
    mockedEpisodes
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce([episode('e1')]);

    const hook = render();
    await settle();
    expect(hook.result.current.episodesState).toBe('error');

    await act(async () => hook.result.current.retry());
    await settle();

    expect(hook.result.current.episodesState).toBe('ready');
    expect(hook.result.current.episodes.map((e) => e.id)).toEqual(['e1']);
  });

  it('reports empty, next up and similar, and patches items in place', async () => {
    mockedSeasons.mockResolvedValue([season('s1', 8)]);
    mockedEpisodes.mockResolvedValue([episode('e1')]);
    mockedNextUp.mockResolvedValue(episode('e1'));
    mockedSimilar.mockResolvedValue([item('x1', 'Series')]);

    const hook = render();
    await settle();

    expect(hook.result.current.series?.id).toBe('series-1');
    expect(hook.result.current.nextUp?.id).toBe('e1');
    expect(hook.result.current.similar.map((s) => s.id)).toEqual(['x1']);

    act(() => {
      hook.result.current.patchEpisode('e1', {isPlayed: true});
      hook.result.current.patchSeason('s1', {isFavorite: true});
    });
    expect(hook.result.current.episodes[0].isPlayed).toBe(true);
    expect(hook.result.current.seasons[0].isFavorite).toBe(true);
  });

  it('treats a lone empty season as not yet built', async () => {
    mockedSeasons
      .mockResolvedValueOnce([season('s1', 0)])
      .mockResolvedValueOnce([season('s1', 10)]);

    render();
    await settle();
    await tick();

    expect(mockedSeasons).toHaveBeenCalledTimes(2);
  });

  it('does not schedule a retry before a slow first answer arrives', async () => {
    let releaseFirst: (value: JellyfinMediaItem[]) => void = () => undefined;
    mockedSeasons.mockImplementationOnce(
      () =>
        new Promise<JellyfinMediaItem[]>((resolve) => {
          releaseFirst = resolve;
        }),
    );

    render();
    await settle();
    await act(async () => {
      jest.advanceTimersByTime(RETRY_MS * 5);
    });
    await settle();
    expect(mockedSeasons).toHaveBeenCalledTimes(1);

    await act(async () => {
      releaseFirst([season('s1', 4)]);
    });
    await settle();
    await act(async () => {
      jest.advanceTimersByTime(RETRY_MS * 5);
    });
    await settle();

    // A complete answer ends it; no retry follows.
    expect(mockedSeasons).toHaveBeenCalledTimes(1);
  });

  it('never schedules a retry for a complete series', async () => {
    mockedSeasons.mockResolvedValue([season('s1', 8), season('s2', 8)]);

    render();
    await settle();
    await act(async () => {
      jest.advanceTimersByTime(RETRY_MS * 5);
    });
    await settle();

    expect(mockedSeasons).toHaveBeenCalledTimes(1);
  });

  it('handed another series, drops the last one before asking for anything', async () => {
    mockedSeasons.mockResolvedValue([season('s1', 2)]);
    mockedEpisodes.mockResolvedValue([episode('e1')]);
    mockedNextUp.mockResolvedValue(episode('e1'));
    mockedSimilar.mockResolvedValue([item('x1', 'Series')]);
    const hook = renderHook(
      ({seriesId}: {seriesId: string}) =>
        useSeriesData({seriesId, serverProfile: profile}),
      {initialProps: {seriesId: 'series-1'}},
    );
    await settle();
    expect(hook.result.current.seasonId).toBe('s1');

    const never = () => new Promise<never>(() => undefined);
    mockedDetails.mockReturnValue(never());
    mockedNextUp.mockReturnValue(never());
    mockedSimilar.mockReturnValue(never());
    mockedSeasons.mockReturnValue(never());
    mockedEpisodes.mockClear();
    hook.rerender({seriesId: 'series-2'});
    await settle();

    expect(hook.result.current.series).toBeNull();
    expect(hook.result.current.nextUp).toBeNull();
    expect(hook.result.current.nextUpSettled).toBe(false);
    expect(hook.result.current.similar).toEqual([]);
    expect(hook.result.current.seasonId).toBeNull();
    // The last series' season is never asked for under the new one.
    expect(mockedEpisodes).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.anything(),
      'series-2',
      's1',
    );
  });

  it('does not update state after unmount', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const hook = render();
    hook.unmount();
    await settle();
    await tick();
    expect(mockedSeasons).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });
});

describe('useStartEpisode', () => {
  it("never offers the last series' first episode for the next one", async () => {
    const firstList = jest.fn(async () => [episode('a1')]);
    const nextList = jest.fn(() => new Promise<JellyfinMediaItem[]>(() => {}));
    const hook = renderHook(
      ({list}: {list: () => Promise<JellyfinMediaItem[]>}) =>
        useStartEpisode(null, true, list),
      {initialProps: {list: firstList}},
    );
    await settle();
    expect(hook.result.current?.id).toBe('a1');

    hook.rerender({list: nextList});
    await settle();
    expect(hook.result.current).toBeNull();
  });
});
