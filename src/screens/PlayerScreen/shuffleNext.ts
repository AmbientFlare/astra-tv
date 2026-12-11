import type {ShuffleSource} from '../LibraryScreen/shuffleSource';
import {shuffled} from '../SeriesScreen/seriesModel';

/**
 * Where a shuffle goes after `itemId`. `order` is set when the order itself
 * changes -- more of it arrived, or a fresh one started -- and then begins
 * with the next title; otherwise the current order carries on.
 */
export interface ShuffleStep {
  nextId: string;
  order?: string[];
}

/** The title that just played never opens the next order. */
const notFirst = (ids: string[], itemId: string): string[] => {
  if (ids[0] !== itemId || ids.length < 2) {
    return ids;
  }
  const out = [...ids];
  [out[0], out[out.length - 1]] = [out[out.length - 1], out[0]];
  return out;
};

/**
 * The next title of a shuffle: the id after this one in the order; at its
 * end, more from the library's source; and with `repeat`, once that is
 * played through too, a fresh order of the same titles. Without `repeat`
 * the end of the order is the end.
 */
export const nextInShuffle = async ({
  itemId,
  order,
  repeat,
  source,
  rand = Math.random,
}: {
  itemId: string;
  order: string[];
  repeat?: boolean;
  source?: ShuffleSource;
  rand?: () => number;
}): Promise<ShuffleStep | null> => {
  const at = order.indexOf(itemId);
  if (at < 0) {
    return null;
  }
  if (order[at + 1]) {
    return {nextId: order[at + 1]};
  }
  let fresh: string[] = [];
  if (source) {
    fresh = await source.next();
    if (fresh.length === 0 && repeat) {
      source.restart();
      fresh = await source.next();
      // A restarted first batch can contain only the title that just ended.
      // Keep that title deferred while drawing again; an empty following
      // batch means it is the only playable title, so the shuffle must stop.
      if (fresh.length > 0 && fresh.every((id) => id === itemId)) {
        const deferred = fresh;
        fresh = await source.next();
        fresh = [...fresh, ...deferred];
      }
    }
  } else if (repeat) {
    fresh = shuffled(order, rand);
  }
  fresh = notFirst(fresh, itemId);
  return fresh.length && fresh[0] !== itemId
    ? {nextId: fresh[0], order: fresh}
    : null;
};
