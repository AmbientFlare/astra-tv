/**
 * Where a library shuffle's order comes from: small random batches of ids,
 * asked for as the order runs out, never a title twice until the library has
 * been played through.
 */
import {
  createShuffleSource,
  SHUFFLE_BATCH,
  SHUFFLE_FIRST_BATCH,
  type ShuffleAsk,
} from '../src/screens/LibraryScreen/shuffleSource';
import type {JellyfinMediaItem} from '../src/services/jellyfin';

const title = (id: string, extra: Partial<JellyfinMediaItem> = {}) =>
  ({id, name: `Sample ${id}`, type: 'Movie', ...extra} as JellyfinMediaItem);

/** A seeded generator, so a failing order can be replayed. */
const seeded = (seed = 7) => {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
};

/**
 * A server holding `items` under each parent: random asks return a random
 * pick of `limit`, other asks a page by position.
 */
const fakeServer = (
  byParent: Record<string, JellyfinMediaItem[]>,
  rand = seeded(11),
) => {
  const ask = jest.fn<ReturnType<ShuffleAsk>, Parameters<ShuffleAsk>>(
    async (parentId, options) => {
      const all = (byParent[parentId ?? ''] ?? []).filter((item) =>
        options.includeItemTypes.split(',').includes(item.type),
      );
      if (options.random) {
        const copy = [...all];
        for (let i = copy.length - 1; i > 0; i -= 1) {
          const j = Math.floor(rand() * (i + 1));
          [copy[i], copy[j]] = [copy[j], copy[i]];
        }
        return {
          items: copy.slice(0, options.limit),
          totalRecordCount: all.length,
        };
      }
      const start = options.startIndex ?? 0;
      return {
        items: all.slice(start, start + options.limit),
        totalRecordCount: all.length,
      };
    },
  );
  return ask;
};

const movies = (count: number) =>
  Array.from({length: count}, (_, index) => title(`m${index}`));

describe('createShuffleSource', () => {
  it('starts from one small request, then keeps extending the order', async () => {
    const ask = fakeServer({lib: movies(20000)});
    const source = createShuffleSource({
      pools: [
        {kind: 'titles', parentId: 'lib', query: {includeItemTypes: 'Movie'}},
      ],
      ask,
      rand: seeded(),
    });

    const first = await source.next();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask.mock.calls[0][1]).toMatchObject({
      limit: SHUFFLE_FIRST_BATCH,
      random: true,
    });
    expect(first).toHaveLength(SHUFFLE_FIRST_BATCH);

    const second = await source.next();
    const third = await source.next();
    expect(ask.mock.calls[1][1]).toMatchObject({limit: SHUFFLE_BATCH});
    expect(second.length).toBeGreaterThan(0);
    expect(third.length).toBeGreaterThan(0);
    const all = [...first, ...second, ...third];
    expect(new Set(all).size).toBe(all.length);
  });

  it('plays a small library through once, then ends until restarted', async () => {
    const ask = fakeServer({lib: movies(5)});
    const source = createShuffleSource({
      pools: [
        {kind: 'titles', parentId: 'lib', query: {includeItemTypes: 'Movie'}},
      ],
      ask,
      rand: seeded(),
    });
    const first = await source.next();
    expect([...first].sort()).toEqual(['m0', 'm1', 'm2', 'm3', 'm4']);
    expect(await source.next()).toEqual([]);

    source.restart();
    const again = await source.next();
    expect([...again].sort()).toEqual(['m0', 'm1', 'm2', 'm3', 'm4']);
  });

  it('finds the titles random batches keep missing by reading the library through', async () => {
    const library = movies(8);
    // A server whose random order always offers the same three.
    const ask = jest.fn<ReturnType<ShuffleAsk>, Parameters<ShuffleAsk>>(
      async (_parentId, options) =>
        options.random
          ? {items: library.slice(0, 3), totalRecordCount: 8}
          : {
              items: library.slice(
                options.startIndex ?? 0,
                (options.startIndex ?? 0) + options.limit,
              ),
              totalRecordCount: 8,
            },
    );
    const source = createShuffleSource({
      pools: [
        {kind: 'titles', parentId: 'lib', query: {includeItemTypes: 'Movie'}},
      ],
      ask,
      rand: seeded(),
    });
    const first = await source.next();
    const rest = await source.next();
    expect([...first, ...rest].sort()).toEqual(
      library.map(({id}) => id).sort(),
    );
  });

  it('keeps one copy of a title pulled in from another server', async () => {
    const ask = fakeServer({
      lib: [
        title('local', {providerIds: {Tmdb: '42'}}),
        title('remote', {providerIds: {Tmdb: '42'}, locationType: 'Remote'}),
        title('other'),
      ],
    });
    const source = createShuffleSource({
      pools: [
        {kind: 'titles', parentId: 'lib', query: {includeItemTypes: 'Movie'}},
      ],
      ask,
      rand: seeded(),
    });
    const ids = await source.next();
    expect(ids).toHaveLength(2);
    expect(ids).toContain('other');
    expect(ids.filter((id) => id === 'local' || id === 'remote')).toHaveLength(
      1,
    );
    // Nor does the other copy come back in a later batch.
    expect(await source.next()).toEqual([]);
  });

  it('plays the episodes of the shows a series pool lists, never the shows', async () => {
    const episode = (id: string, extra: Partial<JellyfinMediaItem> = {}) =>
      title(id, {type: 'Episode', ...extra});
    const ask = fakeServer({
      lib: [title('s1', {type: 'Series'}), title('s2', {type: 'Series'})],
      s1: [episode('s1e1'), episode('s1e2')],
      s2: [episode('s2e1'), episode('s2e2', {locationType: 'Virtual'})],
    });
    const source = createShuffleSource({
      pools: [
        {
          kind: 'series',
          parentId: 'lib',
          seriesQuery: {includeItemTypes: 'Series', genreIds: ['g1']},
          episodeQuery: {includeItemTypes: 'Episode'},
        },
      ],
      ask,
      rand: seeded(),
    });
    const ids = await source.next();
    expect([...ids].sort()).toEqual(['s1e1', 's1e2', 's2e1']);
    expect(ask.mock.calls[0]).toEqual([
      'lib',
      expect.objectContaining({includeItemTypes: 'Series', genreIds: ['g1']}),
    ]);
    const episodeAsks = ask.mock.calls.slice(1);
    expect(episodeAsks.map(([parentId]) => parentId).sort()).toEqual([
      's1',
      's2',
    ]);
    for (const [, options] of episodeAsks) {
      expect(options).toMatchObject({includeItemTypes: 'Episode'});
      expect(options).not.toHaveProperty('genreIds');
    }
  });

  it('draws from every library a split view asks', async () => {
    const ask = fakeServer({
      L1: [title('a1'), title('a2')],
      L3: [title('b1', {type: 'Episode'})],
    });
    const source = createShuffleSource({
      pools: [
        {
          kind: 'titles',
          parentId: 'L1',
          query: {includeItemTypes: 'Movie,Episode'},
        },
        {
          kind: 'titles',
          parentId: 'L3',
          query: {includeItemTypes: 'Movie,Episode'},
        },
      ],
      ask,
      rand: seeded(),
    });
    expect([...(await source.next())].sort()).toEqual(['a1', 'a2', 'b1']);
  });

  it('fails when every request fails', async () => {
    const source = createShuffleSource({
      pools: [
        {kind: 'titles', parentId: 'lib', query: {includeItemTypes: 'Movie'}},
      ],
      ask: jest.fn(async () => {
        throw new Error('offline');
      }),
      rand: seeded(),
    });
    await expect(source.next()).rejects.toThrow('offline');
  });
});
