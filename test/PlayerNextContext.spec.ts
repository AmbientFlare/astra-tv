import {act, renderHook, waitFor} from '@testing-library/react-native';
import {useEpisodeContext} from '../src/screens/PlayerScreen/useEpisodeContext';
import {getAdjacentEpisodes, getItemDetails} from '../src/services/jellyfin';
import {nextInCollection} from '../src/services/jellyfin/collections';
import {
  createPageSource,
  type PlayOrder,
} from '../src/screens/LibraryScreen/playOrder';

jest.mock('../src/services/jellyfin', () => ({
  getAdjacentEpisodes: jest.fn(),
  getEpisodes: jest.fn(async () => []),
  getItemDetails: jest.fn(),
  getMediaSegments: jest.fn(async () => []),
}));
jest.mock('../src/services/jellyfin/collections', () => ({
  nextInCollection: jest.fn(async () => null),
}));
jest.mock('../src/services/storage', () => ({
  getUserPreferences: jest.fn(async () => ({})),
}));
jest.mock('../src/services/logging/trace', () => ({trace: jest.fn()}));

const film = (id: string, type = 'Movie'): any => ({
  id,
  type,
  name: `Sample Film ${id}`,
});
const episode = (id: string, indexNumber: number): any => ({
  id,
  type: 'Episode',
  name: `Sample Show ${id}`,
  seriesId: 'series-a',
  parentId: 'season-a',
  parentIndexNumber: 1,
  indexNumber,
});

const run = (current: any, playOrder?: PlayOrder) =>
  renderHook(() =>
    useEpisodeContext({
      accessToken: 't',
      item: current,
      serverUrl: 'http://example.test',
      userId: 'u',
      onPreferences: jest.fn(),
      playOrder,
    }),
  );

// Lets the hook's lookups (segments, preferences, the order) finish inside act.
const idle = () =>
  act(async () => {
    for (let turn = 0; turn < 10; turn += 1) {
      await Promise.resolve();
    }
  });

describe('Next from a play order', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (nextInCollection as jest.Mock).mockResolvedValue(null);
    (getItemDetails as jest.Mock).mockImplementation(async (...args) =>
      film(args[3]),
    );
    (getAdjacentEpisodes as jest.Mock).mockResolvedValue([
      episode('e1', 1),
      episode('e2', 2),
    ]);
  });

  it('the id after this one in the order is next', async () => {
    const {result} = run(film('a'), {ids: ['a', 'b', 'c']});
    await waitFor(() => expect(result.current.nextEpisode?.id).toBe('b'));
    await idle();
    expect(nextInCollection).not.toHaveBeenCalled();
  });

  it('at the end of the order the source supplies more', async () => {
    const source = {
      next: jest.fn(async () => ['d']),
      restart: jest.fn(),
      known: () => ['a', 'b', 'c'],
    };
    const {result} = run(film('c'), {ids: ['a', 'b', 'c'], source});
    await waitFor(() => expect(result.current.nextEpisode?.id).toBe('d'));
    await idle();
    expect(result.current.nextPlayOrderIds).toEqual(['d']);
  });

  it('an item outside the order (a trailer) has no next', async () => {
    const {result} = run(film('t', 'Trailer'), {ids: ['a', 'b']});
    await idle();
    expect(result.current.nextEpisode).toBeNull();
    expect(nextInCollection).not.toHaveBeenCalled();
  });

  it('a source that rejects is no next', async () => {
    const source = {
      next: jest.fn(async () => {
        throw new Error('offline');
      }),
      restart: jest.fn(),
      known: () => ['c'],
    };
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const {result} = run(film('c'), {ids: ['c'], source});
    await idle();
    expect(result.current.nextEpisode).toBeNull();
    expect(warn).toHaveBeenCalledWith(
      '[Astra] Unable to load the next film:',
      expect.any(Error),
    );
    warn.mockRestore();
  });

  describe('from a page source', () => {
    const page = (ids: string[]) => ({
      page: {items: ids.map((id) => film(id)), totalRecordCount: 100},
      cursors: null,
    });
    const pageOrder = (fetchPage: jest.Mock): PlayOrder => ({
      ids: ['a', 'b', 'c'],
      source: createPageSource(fetchPage, {} as never, 3, null, [
        'a',
        'b',
        'c',
      ]),
    });

    it('gives the same next film when asked twice from the same film', async () => {
      const fetchPage = jest
        .fn()
        .mockResolvedValueOnce(page(['d', 'e']))
        .mockResolvedValueOnce(page(['f']));
      const order = pageOrder(fetchPage);
      const first = run(film('c'), order);
      await waitFor(() =>
        expect(first.result.current.nextEpisode?.id).toBe('d'),
      );
      const second = run(film('c'), order);
      await waitFor(() =>
        expect(second.result.current.nextEpisode?.id).toBe('d'),
      );
      await idle();
      expect(fetchPage).toHaveBeenCalledTimes(1);
    });

    it('gives the same next film after Back to the detail page and Play again', async () => {
      const fetchPage = jest
        .fn()
        .mockResolvedValueOnce(page(['d', 'e']))
        .mockResolvedValueOnce(page(['f']));
      const order = pageOrder(fetchPage);
      const first = run(film('c'), order);
      await waitFor(() =>
        expect(first.result.current.nextEpisode?.id).toBe('d'),
      );
      first.unmount();
      const again = run(film('c'), order);
      await waitFor(() =>
        expect(again.result.current.nextEpisode?.id).toBe('d'),
      );
      await idle();
      expect(fetchPage).toHaveBeenCalledTimes(1);
    });

    it('a later film reads on from the cache, not from its own ids', async () => {
      const fetchPage = jest
        .fn()
        .mockResolvedValueOnce(page(['d', 'e']))
        .mockResolvedValueOnce(page(['f']));
      const order = pageOrder(fetchPage);
      const first = run(film('c'), order);
      await waitFor(() =>
        expect(first.result.current.nextEpisode?.id).toBe('d'),
      );
      // A later player is handed the new page as its ids. At the end of
      // them it reads one more page, and asking again reads nothing.
      const chained = {ids: ['d', 'e'], source: order.source};
      const later = run(film('e'), chained);
      await waitFor(() =>
        expect(later.result.current.nextEpisode?.id).toBe('f'),
      );
      later.unmount();
      const again = run(film('e'), chained);
      await waitFor(() =>
        expect(again.result.current.nextEpisode?.id).toBe('f'),
      );
      await idle();
      expect(fetchPage).toHaveBeenCalledTimes(2);
    });

    it('retries a read that was turned down', async () => {
      const fetchPage = jest
        .fn()
        .mockRejectedValueOnce(new Error('offline'))
        .mockResolvedValueOnce(page(['d']));
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const order = pageOrder(fetchPage);
      const first = run(film('c'), order);
      await idle();
      expect(first.result.current.nextEpisode).toBeNull();
      first.unmount();
      const again = run(film('c'), order);
      await waitFor(() =>
        expect(again.result.current.nextEpisode?.id).toBe('d'),
      );
      warn.mockRestore();
    });
  });

  it('an episode with a play order still gets its next episode', async () => {
    const {result} = run(episode('e1', 1), {ids: ['e1', 'x']});
    await waitFor(() => expect(result.current.nextEpisode?.id).toBe('e2'));
    await idle();
    expect(getAdjacentEpisodes).toHaveBeenCalled();
  });

  it('a play order of just this film has no next and no collection look', async () => {
    jest.useFakeTimers();
    try {
      const {result} = run(film('m'), {ids: ['m']});
      await idle();
      await act(async () => {
        await jest.advanceTimersByTimeAsync(30000);
      });
      expect(result.current.nextEpisode).toBeNull();
      expect(nextInCollection).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  describe('a film with no order', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    const advance = (ms: number) =>
      act(async () => {
        await jest.advanceTimersByTimeAsync(ms);
      });

    it('asks its collection once the stream has had 20 s', async () => {
      (nextInCollection as jest.Mock).mockResolvedValue('n');
      const {result} = run(film('m'));
      await advance(19999);
      expect(nextInCollection).not.toHaveBeenCalled();
      await advance(1);
      expect(nextInCollection).toHaveBeenCalledWith(
        'http://example.test',
        't',
        'u',
        'm',
        expect.objectContaining({aborted: false}),
      );
      await advance(0);
      expect(result.current.nextEpisode?.id).toBe('n');
    });

    it('aborts the active collection lookup on exit', async () => {
      const {unmount} = run(film('m'));
      await advance(20000);
      const signal = (nextInCollection as jest.Mock).mock.calls[0][4];
      expect(signal.aborted).toBe(false);
      unmount();
      expect(signal.aborted).toBe(true);
    });

    it('does not ask if the player is gone first', async () => {
      const {unmount} = run(film('m'));
      await advance(10000);
      unmount();
      await advance(30000);
      expect(nextInCollection).not.toHaveBeenCalled();
    });

    it('a film in no collection has no next', async () => {
      const {result} = run(film('m'));
      await advance(20000);
      expect(nextInCollection).toHaveBeenCalled();
      expect(result.current.nextEpisode).toBeNull();
    });
  });
});
