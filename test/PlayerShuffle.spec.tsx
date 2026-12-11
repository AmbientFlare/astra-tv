import {renderHook, waitFor} from '@testing-library/react-native';
import {useEpisodeContext} from '../src/screens/PlayerScreen/useEpisodeContext';
import {getAdjacentEpisodes, getItemDetails} from '../src/services/jellyfin';
import {
  decideEndOfPlayback,
  nextUnattendedSince,
  unattendedMinutesSince,
} from '../src/services/episodePlayback';
import type {ShuffleSource} from '../src/screens/LibraryScreen/shuffleSource';

jest.mock('../src/services/jellyfin', () => ({
  getAdjacentEpisodes: jest.fn(),
  getEpisodes: jest.fn(async () => []),
  getItemDetails: jest.fn(),
  getMediaSegments: jest.fn(async () => []),
}));
jest.mock('../src/services/storage', () => ({
  getUserPreferences: jest.fn(async () => ({})),
}));
jest.mock('../src/services/logging/trace', () => ({trace: jest.fn()}));

const episode = (id: string, indexNumber: number): any => ({
  id,
  type: 'Episode',
  title: `Invented ${id}`,
  seriesId: 'series-a',
  parentId: 'season-a',
  parentIndexNumber: 1,
  indexNumber,
});

const run = (
  current: any,
  shuffleIds?: string[],
  more: {shuffleRepeat?: boolean; shuffleSource?: ShuffleSource} = {},
) =>
  renderHook(() =>
    useEpisodeContext({
      accessToken: 't',
      item: current,
      serverUrl: 'http://example.test',
      userId: 'u',
      onPreferences: jest.fn(),
      shuffleIds,
      ...more,
    }),
  );

const titleOf = (id: string, type: string): any => ({
  id,
  type,
  name: `Sample ${id}`,
});

describe('player shuffle order', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getItemDetails as jest.Mock).mockImplementation(async (...args) =>
      episode(args[3], 9),
    );
    (getAdjacentEpisodes as jest.Mock).mockResolvedValue([
      episode('e1', 1),
      episode('e2', 2),
    ]);
  });

  it('with a shuffle order the next episode is the next id in it', async () => {
    const {result} = run(episode('c', 3), ['b', 'c', 'a']);
    await waitFor(() => expect(result.current.nextEpisode?.id).toBe('a'));
    expect(getItemDetails).toHaveBeenCalledWith(
      'http://example.test',
      't',
      'u',
      'a',
    );
    expect(getAdjacentEpisodes).not.toHaveBeenCalled();
  });

  it('the last id in the order has no next episode', async () => {
    const {result} = run(episode('a', 3), ['b', 'c', 'a']);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(result.current.nextEpisode).toBeNull();
    expect(getItemDetails).not.toHaveBeenCalled();
  });

  it('an id missing from the order has no next episode', async () => {
    const {result} = run(episode('z', 3), ['b', 'c']);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(result.current.nextEpisode).toBeNull();
  });

  it("without a shuffle order the next episode is today's", async () => {
    const {result} = run(episode('e1', 1));
    await waitFor(() => expect(result.current.nextEpisode?.id).toBe('e2'));
    expect(getItemDetails).not.toHaveBeenCalled();
  });
});

describe('library shuffle in the player', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it.each(['Movie', 'MusicVideo', 'Video'])(
    'advances a %s to the next shuffled title',
    async (type) => {
      (getItemDetails as jest.Mock).mockImplementation(async (...args) =>
        titleOf(args[3], type),
      );
      const {result} = run(titleOf('a', type), ['a', 'b', 'c'], {
        shuffleRepeat: true,
      });
      await waitFor(() => expect(result.current.nextEpisode?.id).toBe('b'));
      // The order carries on unchanged.
      expect(result.current.nextShuffleIds).toBeUndefined();
      expect(getAdjacentEpisodes).not.toHaveBeenCalled();
    },
  );

  it('a shuffled title goes straight into the next one, with no countdown', () => {
    for (const itemType of ['Movie', 'MusicVideo', 'Video', 'Episode']) {
      for (const autoplayEnabled of [true, false]) {
        // Shuffle is the viewer asking for one title after another; the
        // next-episode countdown setting is not theirs to wait through.
        expect(
          decideEndOfPlayback({
            autoplayEnabled,
            consecutiveAutoAdvances: 0,
            hasNextEpisode: true,
            itemType,
            shuffled: true,
          }),
        ).toBe('advance');
      }
    }
  });

  // A shuffle can be music videos on screens all night, so it asks after a
  // stretch of time the viewer sets, not after a few titles.
  it('asks if still watching only after the shuffle time set', () => {
    const decide = (unattendedMinutes: number, after?: number) =>
      decideEndOfPlayback({
        autoplayEnabled: true,
        consecutiveAutoAdvances: 40,
        hasNextEpisode: true,
        itemType: 'MusicVideo',
        shuffled: true,
        stillWatchingAfterEpisodes: 3,
        unattendedMinutes,
        shuffleStillWatchingAfterMinutes: after,
      });
    expect(decide(59, 60)).toBe('advance');
    expect(decide(60, 60)).toBe('confirm');
    expect(decide(479, 480)).toBe('advance');
    // Four hours when nothing was set.
    expect(decide(239)).toBe('advance');
    expect(decide(240)).toBe('confirm');
  });

  it('with the shuffle time set to never, keeps playing', () => {
    expect(
      decideEndOfPlayback({
        autoplayEnabled: true,
        consecutiveAutoAdvances: 500,
        hasNextEpisode: true,
        itemType: 'MusicVideo',
        shuffled: true,
        unattendedMinutes: 24 * 60 * 7,
        shuffleStillWatchingAfterMinutes: 0,
      }),
    ).toBe('advance');
  });

  it('episodes outside a shuffle still ask after the episode count', () => {
    expect(
      decideEndOfPlayback({
        autoplayEnabled: true,
        consecutiveAutoAdvances: 2,
        hasNextEpisode: true,
        itemType: 'Episode',
        stillWatchingAfterEpisodes: 3,
        unattendedMinutes: 1,
        shuffleStillWatchingAfterMinutes: 0,
      }),
    ).toBe('confirm');
  });

  it('the unattended stretch carries over automatic hand-offs only', () => {
    expect(nextUnattendedSince(1000, true)).toBe(1000);
    expect(nextUnattendedSince(1000, false)).toBeUndefined();
    expect(unattendedMinutesSince(0, 90 * 60_000)).toBe(90);
  });

  it('with shuffleRepeat the last title is followed by a fresh order', async () => {
    (getItemDetails as jest.Mock).mockImplementation(async (...args) =>
      titleOf(args[3], 'Movie'),
    );
    const order = ['a', 'b', 'c', 'd'];
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const {result, unmount} = run(titleOf('d', 'Movie'), order, {
        shuffleRepeat: true,
      });
      await waitFor(() => expect(result.current.nextEpisode).not.toBeNull());
      const fresh = result.current.nextShuffleIds as string[];
      expect([...fresh].sort()).toEqual(['a', 'b', 'c', 'd']);
      expect(fresh[0]).not.toBe('d');
      expect(result.current.nextEpisode?.id).toBe(fresh[0]);
      unmount();
    }
  });

  it('without shuffleRepeat the end of the order is the end', async () => {
    (getItemDetails as jest.Mock).mockImplementation(async (...args) =>
      titleOf(args[3], 'Episode'),
    );
    const {result} = run(episode('c', 3), ['a', 'b', 'c']);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(result.current.nextEpisode).toBeNull();
    expect(getItemDetails).not.toHaveBeenCalled();
  });

  it('at the end of what it has, asks the library for more of the order', async () => {
    (getItemDetails as jest.Mock).mockImplementation(async (...args) =>
      titleOf(args[3], 'Movie'),
    );
    const source: ShuffleSource = {
      next: jest.fn(async () => ['x', 'y']),
      restart: jest.fn(),
    };
    const {result} = run(titleOf('b', 'Movie'), ['a', 'b'], {
      shuffleRepeat: true,
      shuffleSource: source,
    });
    await waitFor(() => expect(result.current.nextEpisode?.id).toBe('x'));
    expect(result.current.nextShuffleIds).toEqual(['x', 'y']);
    expect(source.restart).not.toHaveBeenCalled();
  });

  it('when the library is played through it starts it again', async () => {
    (getItemDetails as jest.Mock).mockImplementation(async (...args) =>
      titleOf(args[3], 'Movie'),
    );
    const next = jest
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(['b', 'a']);
    const source: ShuffleSource = {next, restart: jest.fn()};
    const {result} = run(titleOf('b', 'Movie'), ['a', 'b'], {
      shuffleRepeat: true,
      shuffleSource: source,
    });
    await waitFor(() => expect(result.current.nextEpisode?.id).toBe('a'));
    expect(source.restart).toHaveBeenCalledTimes(1);
    // Never the title that just played first.
    expect(result.current.nextShuffleIds).toEqual(['a', 'b']);
  });
});
