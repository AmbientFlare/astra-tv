import type {JellyfinMediaItem} from '../../services/jellyfin/types';

/** Row 1 (Continue and Next Up merged) holds at most this many cards. */
export const ROW_ONE_LIMIT = 24;

const playedAt = (item: JellyfinMediaItem) =>
  item.lastPlayedDate ? Date.parse(item.lastPlayedDate) || 0 : 0;

/**
 * Row 1: what the viewer is part way through, newest first, then the next
 * episode of each other series. A series already resuming gets no Next Up
 * card, and no item appears twice.
 */
export const mergeRowOne = (
  resume: JellyfinMediaItem[],
  nextUp: JellyfinMediaItem[],
): JellyfinMediaItem[] => {
  const ordered = [...resume].sort((a, b) => playedAt(b) - playedAt(a));
  const ids = new Set<string>();
  const series = new Set<string>();
  const merged: JellyfinMediaItem[] = [];

  for (const item of ordered) {
    if (!ids.has(item.id)) {
      ids.add(item.id);
      if (item.seriesId) {
        series.add(item.seriesId);
      }
      merged.push(item);
    }
  }
  for (const item of nextUp) {
    if (!ids.has(item.id) && !(item.seriesId && series.has(item.seriesId))) {
      ids.add(item.id);
      merged.push(item);
    }
  }
  return merged.slice(0, ROW_ONE_LIMIT);
};
