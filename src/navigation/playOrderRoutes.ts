import type {PlayOrder} from '../screens/LibraryScreen/playOrder';

/**
 * The order a detail page hands to the player: only for the item the page
 * was opened for. A trailer or extra played from it has none.
 */
export const detailPlayOrder = (
  detailItemId: string,
  playedItemId: string,
  playOrder?: PlayOrder,
): PlayOrder | undefined =>
  playedItemId === detailItemId ? playOrder : undefined;

/**
 * The order after a step to the next film: more ids keep the same source,
 * otherwise the current order carries on.
 */
export const nextPlayerPlayOrder = (
  current?: PlayOrder,
  playOrderIds?: string[],
): PlayOrder | undefined =>
  playOrderIds ? {ids: playOrderIds, source: current?.source} : current;
