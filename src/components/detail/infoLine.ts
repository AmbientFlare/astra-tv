import {formatClockTime} from '../../services/jellyfin/liveTv';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import {formatRuntimeShort, TICKS_PER_SECOND} from '../../utils/duration';

/**
 * When the title would finish if it started now (or resumed now), in the
 * device's clock format. Empty when the runtime is unknown.
 */
export const endsAt = (
  item: Pick<JellyfinMediaItem, 'runTimeTicks' | 'resumePositionTicks'>,
  now: Date,
): string | undefined => {
  if (!item.runTimeTicks || item.runTimeTicks <= 0) {
    return undefined;
  }
  const remainingTicks = Math.max(
    0,
    item.runTimeTicks - (item.resumePositionTicks ?? 0),
  );
  return formatClockTime(
    now.getTime() + (remainingTicks / TICKS_PER_SECOND) * 1000,
  );
};

/**
 * Year, runtime, rating and ends-at for a movie's info line. The star rating
 * is drawn by the layout, not listed here.
 */
export const movieInfoParts = (
  item: Pick<
    JellyfinMediaItem,
    'productionYear' | 'runTimeTicks' | 'resumePositionTicks' | 'officialRating'
  >,
  now: Date,
): string[] =>
  [
    item.productionYear ? String(item.productionYear) : undefined,
    formatRuntimeShort(item.runTimeTicks),
    item.officialRating ?? undefined,
    endsAt(item, now),
  ].filter((part): part is string => Boolean(part));
