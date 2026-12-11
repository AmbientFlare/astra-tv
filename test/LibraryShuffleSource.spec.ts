/**
 * Where a library shuffle's order comes from: small random batches of ids,
 * asked for as the order runs out, never a title twice until the library has
 * been played through.
 */
import {
  createShuffleSource,
  SHUFFLE_BATCH,
  SHUFFLE_FIRST_BATCH,
  SHUFFLE_SWEEP_PAGE,
  SHUFFLE_SWEEP_PARALLEL,
  type ShuffleAsk,
  type ShufflePool,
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

  it('sweeps the library when the first random batch is empty', async () => {
    const library = movies(3);
    const ask = jest.fn<ReturnType<ShuffleAsk>, Parameters<ShuffleAsk>>(
      async (_parentId, options) =>
        options.random
          ? {items: [], totalRecordCount: library.length}
          : {
              items: library.slice(
                options.startIndex ?? 0,
                (options.startIndex ?? 0) + options.limit,
              ),
              totalRecordCount: library.length,
            },
    );
    const source = createShuffleSource({
      pools: [
        {kind: 'titles', parentId: 'lib', query: {includeItemTypes: 'Movie'}},
      ],
      ask,
      rand: seeded(),
    });

    expect([...(await source.next())].sort()).toEqual(['m0', 'm1', 'm2']);
    expect(ask.mock.calls.map(([, options]) => options.random)).toEqual([
      true,
      false,
    ]);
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

  describe('with shows picked by a show-level filter', () => {
    const pool: ShufflePool = {
      kind: 'series',
      parentId: 'lib',
      seriesQuery: {includeItemTypes: 'Series', genreIds: ['g1']},
      episodeQuery: {includeItemTypes: 'Episode'},
    };

    /**
     * A library of shows, some in genre g1, and a random order that keeps
     * offering the same two shows and the same first episodes of each, so
     * random rounds alone never reach the rest. Episodes are found under
     * their show and, recursively, under the library.
     */
    const showServer = (
      shows: Array<{id: string; genre: string; episodes: number}>,
    ) => {
      const series = shows.map((show) => ({
        ...title(show.id, {type: 'Series'}),
        genre: show.genre,
      }));
      const episodesOf = (showId: string, count: number) =>
        Array.from({length: count}, (_, index) =>
          title(`${showId}e${index}`, {type: 'Episode', seriesId: showId}),
        );
      const byShow = new Map(
        shows.map((show) => [show.id, episodesOf(show.id, show.episodes)]),
      );
      const everyEpisode = shows.flatMap((show) => byShow.get(show.id) ?? []);
      let inFlight = 0;
      let mostAtOnce = 0;
      const ask = jest.fn<ReturnType<ShuffleAsk>, Parameters<ShuffleAsk>>(
        async (parentId, options) => {
          // Counts the read-through's asks in flight together.
          const counted = !options.random;
          inFlight += counted ? 1 : 0;
          mostAtOnce = Math.max(mostAtOnce, inFlight);
          await Promise.resolve();
          inFlight -= counted ? 1 : 0;
          const all: JellyfinMediaItem[] =
            options.includeItemTypes === 'Series'
              ? series.filter(
                  (show) =>
                    !options.genreIds?.length ||
                    options.genreIds.includes(show.genre),
                )
              : parentId === 'lib'
              ? everyEpisode
              : byShow.get(parentId ?? '') ?? [];
          const start = options.random ? 0 : options.startIndex ?? 0;
          return {
            items: all.slice(start, start + options.limit),
            totalRecordCount: all.length,
          };
        },
      );
      const matching = shows
        .filter((show) => show.genre === 'g1')
        .flatMap((show) => (byShow.get(show.id) ?? []).map(({id}) => id));
      return {ask, matching, mostAtOnce: () => mostAtOnce};
    };

    /** Every id a source hands out until it says the cycle is over. */
    const playThrough = async (source: {next: () => Promise<string[]>}) => {
      const played: string[] = [];
      for (let round = 0; round < 50; round += 1) {
        const ids = await source.next();
        if (ids.length === 0) {
          return played;
        }
        played.push(...ids);
      }
      throw new Error('the cycle never ended');
    };

    it('plays every matching episode once before any repeats', async () => {
      const {ask, matching} = showServer([
        {id: 'a', genre: 'g1', episodes: 30},
        {id: 'b', genre: 'g1', episodes: 25},
        {id: 'c', genre: 'g1', episodes: 12},
        {id: 'd', genre: 'g2', episodes: 40},
        {id: 'e', genre: 'g1', episodes: 3},
      ]);
      const source = createShuffleSource({pools: [pool], ask, rand: seeded()});

      const played = await playThrough(source);
      expect(new Set(played).size).toBe(played.length);
      expect([...played].sort()).toEqual([...matching].sort());
      expect(played.some((id) => id.startsWith('d'))).toBe(false);

      // A fresh cycle starts only after a restart.
      source.restart();
      expect((await source.next()).length).toBeGreaterThan(0);
    });

    it('reads few big shows through show by show, a few at a time', async () => {
      const shows = Array.from({length: 9}, (_, index) => ({
        id: `s${index}`,
        genre: 'g1',
        episodes: 4,
      }));
      // Plenty of other episodes in the library: reading it whole would
      // take more requests than asking each matching show.
      const {ask, matching, mostAtOnce} = showServer([
        ...shows,
        {id: 'big', genre: 'g2', episodes: SHUFFLE_SWEEP_PAGE * 12},
      ]);
      const source = createShuffleSource({pools: [pool], ask, rand: seeded()});

      const played = await playThrough(source);
      expect([...played].sort()).toEqual([...matching].sort());
      const libraryEpisodeReads = ask.mock.calls.filter(
        ([parentId, options]) =>
          parentId === 'lib' &&
          options.includeItemTypes === 'Episode' &&
          !options.random,
      );
      expect(libraryEpisodeReads.length).toBeLessThanOrEqual(1);
      expect(mostAtOnce()).toBeLessThanOrEqual(SHUFFLE_SWEEP_PARALLEL);
    });

    it('reads many small shows through from the library in pages', async () => {
      const {ask, matching} = showServer(
        Array.from({length: 40}, (_, index) => ({
          id: `s${index}`,
          genre: index % 2 === 0 ? 'g1' : 'g2',
          episodes: 3,
        })),
      );
      const source = createShuffleSource({pools: [pool], ask, rand: seeded()});

      const played = await playThrough(source);
      expect([...played].sort()).toEqual([...matching].sort());
      // 120 episodes fit one page: no show is read on its own.
      const showReads = ask.mock.calls.filter(
        ([parentId, options]) => parentId !== 'lib' && !options.random,
      );
      expect(showReads).toHaveLength(0);
    });
  });
});
