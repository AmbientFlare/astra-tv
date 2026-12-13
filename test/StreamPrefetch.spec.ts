/**
 * In a shuffle the next title's stream is asked for in the last seconds of
 * the current one, so the next player can start without waiting on the
 * server. Only a player asking for exactly the same thing takes it.
 */
import {
  PREFETCH_MAX_AGE_MS,
  clearPrefetchedStream,
  peekPrefetchedStream,
  prefetchStream,
  takePrefetchedStream,
} from '../src/services/episodePlayback/streamPrefetch';

const key = {
  serverUrl: 'https://server.invalid',
  userId: 'user',
  itemId: 'next-1',
  startTicks: 0,
  mediaSourceId: undefined as string | undefined,
};
const stream: any = {itemId: 'next-1', url: 'https://server.invalid/a.m3u8'};

beforeEach(() => clearPrefetchedStream());

describe('next stream prefetch', () => {
  it('hands the fetched stream to a player asking for the same title', async () => {
    const request = jest.fn(async () => stream);
    prefetchStream(key, request, 1000);
    await expect(takePrefetchedStream(key, 2000)).resolves.toBe(stream);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('is taken once', async () => {
    prefetchStream(key, async () => stream, 1000);
    await takePrefetchedStream(key, 2000);
    expect(takePrefetchedStream(key, 2000)).toBeUndefined();
  });

  it('asks the server once for the same title', () => {
    const request = jest.fn(async () => stream);
    prefetchStream(key, request, 1000);
    prefetchStream(key, request, 1500);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['another title', {itemId: 'other'}],
    ['another start', {startTicks: 10}],
    ['another version', {mediaSourceId: 'b'}],
    ['another server', {serverUrl: 'https://other.invalid'}],
    ['another user', {userId: 'someone'}],
  ])('is not used for %s', (_, change) => {
    prefetchStream(key, async () => stream, 1000);
    expect(takePrefetchedStream({...key, ...change}, 2000)).toBeUndefined();
  });

  it('is not used once it is old', () => {
    prefetchStream(key, async () => stream, 1000);
    expect(
      takePrefetchedStream(key, 1000 + PREFETCH_MAX_AGE_MS + 1),
    ).toBeUndefined();
  });

  it('a failed fetch is dropped, so the player asks itself', async () => {
    prefetchStream(
      key,
      async () => {
        throw new Error('offline');
      },
      1000,
    );
    await new Promise((resolve) => setImmediate(resolve));
    expect(takePrefetchedStream(key, 2000)).toBeUndefined();
  });

  it('can be looked at without being taken', async () => {
    prefetchStream(key, async () => stream, 1000);
    await expect(peekPrefetchedStream(key, 2000)).resolves.toBe(stream);
    await expect(takePrefetchedStream(key, 2000)).resolves.toBe(stream);
    expect(peekPrefetchedStream(key, 2000)).toBeUndefined();
  });

  it('is not looked at for another title or once old', () => {
    prefetchStream(key, async () => stream, 1000);
    expect(peekPrefetchedStream({...key, itemId: 'other'}, 2000)).toBeUndefined();
    expect(
      peekPrefetchedStream(key, 1000 + PREFETCH_MAX_AGE_MS + 1),
    ).toBeUndefined();
  });
});
