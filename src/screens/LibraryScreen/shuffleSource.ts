import {
  dedupeItems,
  type JellyfinMediaItem,
  type ShuffleIdsOptions,
  type ShuffleQuery,
} from '../../services/jellyfin';
import type {JellyfinItemsPage} from '../../services/jellyfin/types';
import {shuffled} from '../SeriesScreen/seriesModel';

/**
 * Ids in the first ask. Small, so the first title starts after one quick
 * request however big the library is.
 */
export const SHUFFLE_FIRST_BATCH = 20;
/** Ids in each later ask, made as the player reaches the end of the order. */
export const SHUFFLE_BATCH = 100;
/** Page size when reading a library through for the titles left unplayed. */
export const SHUFFLE_SWEEP_PAGE = 500;
/** Shows read at once when a filtered view's shows are read through. */
export const SHUFFLE_SWEEP_PARALLEL = 4;
/** Shows asked for at most per round when shows are picked before episodes. */
const SERIES_PER_ROUND = 10;
/** About how many episodes each of those shows gives a round. */
const EPISODES_PER_SERIES = 5;

/**
 * Somewhere a shuffle draws titles from. `titles` asks for playable items
 * directly. `series` picks shows by the show's own filters (genre, year,
 * rating, favorite), then plays their episodes, for filters an episode does
 * not carry itself.
 */
export type ShufflePool =
  | {kind: 'titles'; parentId?: string; query: ShuffleQuery}
  | {
      kind: 'series';
      parentId?: string;
      seriesQuery: ShuffleQuery;
      episodeQuery: ShuffleQuery;
    };

export type ShuffleAsk = (
  parentId: string | undefined,
  options: ShuffleIdsOptions,
) => Promise<JellyfinItemsPage>;

/**
 * More of a library's shuffled order, as it is needed. `next` resolves to
 * the next ids, none played since the last `restart`; empty means the
 * library has been played through.
 */
export interface ShuffleSource {
  next: () => Promise<string[]>;
  restart: () => void;
}

const isVirtual = (item: JellyfinMediaItem) =>
  item.locationType?.toLowerCase() === 'virtual';

/** Every answer that came back; a failure only when every ask failed. */
const settle = async <T>(asks: Array<Promise<T[]> | T[]>): Promise<T[]> => {
  const settled = await Promise.allSettled(asks);
  const fulfilled = settled.flatMap((result) =>
    result.status === 'fulfilled' ? [result.value] : [],
  );
  if (asks.length > 0 && fulfilled.length === 0) {
    throw (settled[0] as PromiseRejectedResult).reason;
  }
  return fulfilled.flat();
};

/**
 * A library's shuffle, asked for in small random batches (SortBy=Random)
 * rather than read whole: a library of tens of thousands starts at once and
 * only the ids played are ever fetched. Titles already handed out are
 * dropped from later batches, copies from other servers included. When a
 * random batch brings nothing new the library is read through by name, ids
 * only, for whatever is left -- shows picked by a filter included, through
 * their episodes; when nothing is left it has been played through.
 */
export const createShuffleSource = ({
  pools,
  ask,
  rand = Math.random,
}: {
  pools: ShufflePool[];
  ask: ShuffleAsk;
  rand?: () => number;
}): ShuffleSource => {
  let played: JellyfinMediaItem[] = [];
  let started = false;
  /** Each titles pool's size, once the server has said. */
  const totals = new Map<number, number>();

  // Pools share a batch by size once every one is known; shows are not
  // counted in episodes, so with a series pool the shares stay even.
  const shareOf = (index: number, limit: number) => {
    const known =
      pools.every((pool, at) => pool.kind === 'titles' && totals.has(at)) &&
      pools.length > 1;
    const sum = known
      ? Array.from(totals.values()).reduce((a, b) => a + b, 0)
      : 0;
    if (!known || sum === 0) {
      return Math.ceil(limit / pools.length);
    }
    const size = totals.get(index) ?? 0;
    return size === 0 ? 0 : Math.max(1, Math.round((limit * size) / sum));
  };

  const randomFrom = async (
    pool: ShufflePool,
    index: number,
    limit: number,
  ): Promise<JellyfinMediaItem[]> => {
    if (pool.kind === 'titles') {
      const page = await ask(pool.parentId, {
        ...pool.query,
        limit,
        random: true,
      });
      totals.set(index, page.totalRecordCount);
      return page.items;
    }
    const count = Math.min(
      SERIES_PER_ROUND,
      Math.ceil(limit / EPISODES_PER_SERIES),
    );
    const shows = dedupeItems(
      (
        await ask(pool.parentId, {
          ...pool.seriesQuery,
          limit: count,
          random: true,
        })
      ).items,
    );
    const each = Math.ceil(limit / count);
    return settle(
      shows.map(async (show) => {
        const page = await ask(show.id, {
          ...pool.episodeQuery,
          limit: each,
          random: true,
        });
        return page.items;
      }),
    );
  };

  /** Everything an ask matches, by name, a page at a time. */
  const readAll = async (
    parentId: string | undefined,
    query: ShuffleQuery,
    from?: JellyfinItemsPage,
  ) => {
    const found = [...(from?.items ?? [])];
    let total = from?.totalRecordCount ?? Infinity;
    for (let start = found.length; start < total; ) {
      const page = await ask(parentId, {
        ...query,
        limit: SHUFFLE_SWEEP_PAGE,
        startIndex: start,
        random: false,
      });
      found.push(...page.items);
      total = page.totalRecordCount;
      if (page.items.length === 0) {
        break;
      }
      start += page.items.length;
    }
    return found;
  };

  // The episodes of every matching show, read the cheaper way: the view's
  // episodes kept by show when that takes fewer pages than there are shows,
  // otherwise each show's own, a few shows at a time.
  const readShows = async (
    pool: Extract<ShufflePool, {kind: 'series'}>,
  ): Promise<JellyfinMediaItem[]> => {
    const shows = await readAll(pool.parentId, pool.seriesQuery);
    if (shows.length === 0) {
      return [];
    }
    const first = await ask(pool.parentId, {
      ...pool.episodeQuery,
      limit: SHUFFLE_SWEEP_PAGE,
      startIndex: 0,
      random: false,
    });
    if (
      Math.ceil(first.totalRecordCount / SHUFFLE_SWEEP_PAGE) <= shows.length
    ) {
      const ids = new Set(shows.map(({id}) => id));
      return (await readAll(pool.parentId, pool.episodeQuery, first)).filter(
        (episode) =>
          episode.seriesId !== undefined && ids.has(episode.seriesId),
      );
    }
    const unique = dedupeItems(shows);
    const found: JellyfinMediaItem[] = [];
    for (let at = 0; at < unique.length; at += SHUFFLE_SWEEP_PARALLEL) {
      found.push(
        ...(await settle(
          unique
            .slice(at, at + SHUFFLE_SWEEP_PARALLEL)
            .map((show) => readAll(show.id, pool.episodeQuery)),
        )),
      );
    }
    return found;
  };

  const sweep = async () => {
    const found: JellyfinMediaItem[] = [];
    for (const pool of pools) {
      found.push(
        ...(pool.kind === 'titles'
          ? await readAll(pool.parentId, pool.query)
          : await readShows(pool)),
      );
    }
    return found;
  };

  const unplayed = (items: JellyfinMediaItem[]) =>
    dedupeItems(
      items.filter((item) => !isVirtual(item)),
      played,
    );

  return {
    next: async () => {
      const limit = started ? SHUFFLE_BATCH : SHUFFLE_FIRST_BATCH;
      started = true;
      if (pools.length === 0) {
        return [];
      }
      let fresh = unplayed(
        await settle(
          pools.map((pool, index) => {
            const share = shareOf(index, limit);
            return share > 0 ? randomFrom(pool, index, share) : [];
          }),
        ),
      );
      if (fresh.length === 0 && played.length > 0) {
        fresh = unplayed(await sweep());
      }
      played = played.concat(fresh);
      return shuffled(fresh, rand).map(({id}) => id);
    },
    restart: () => {
      played = [];
    },
  };
};
