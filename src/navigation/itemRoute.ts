/**
 * Which detail screen an item belongs on.
 *
 * A view can hand back any item type it likes — a row of episodes, a mix of
 * series and movies, whatever the server groups together — so the type on the
 * item decides the destination rather than the row it was tapped in.
 */
export type DetailRoute = 'detail' | 'series' | 'library' | 'musicAlbum';

/** What an item carries that decides which series, season or episode opens. */
export type RoutableItem = {
  id?: string;
  isFolder?: boolean;
  type?: string;
  seriesId?: string;
  seasonId?: string;
  parentId?: string;
};

/** What the series page opens on. */
export interface SeriesTarget {
  seriesId: string;
  initialSeasonId?: string;
  focusEpisodeId?: string;
}

/**
 * The series page's props for a Series, Season or Episode. An episode or
 * season whose series is unknown has no target.
 */
export const seriesTargetForItem = (
  item: RoutableItem,
): SeriesTarget | null => {
  if (item.type === 'Series' && item.id) {
    return {seriesId: item.id};
  }
  if (item.type === 'Season') {
    const seriesId = item.seriesId ?? item.parentId;
    return seriesId
      ? {seriesId, ...(item.id ? {initialSeasonId: item.id} : {})}
      : null;
  }
  if (item.type === 'Episode' && item.seriesId) {
    const initialSeasonId = item.seasonId ?? item.parentId;
    return {
      seriesId: item.seriesId,
      ...(initialSeasonId ? {initialSeasonId} : {}),
      ...(item.id ? {focusEpisodeId: item.id} : {}),
    };
  }
  return null;
};

/**
 * Item types that hold other items but have no detail screen of their own.
 * Series and Season are folders too, but the series page renders their
 * children itself, so they are deliberately absent.
 */
const BROWSABLE_FOLDER_TYPES = [
  'BoxSet',
  // A channel plugin's channel and the folders inside it.
  'Channel',
  'ChannelFolderItem',
  'CollectionFolder',
  'Folder',
  'UserView',
];

export const detailRouteForItem = (item: RoutableItem): DetailRoute => {
  // Series always opens its page; an episode or season only when its series
  // is known. Anything else playable opens the single-item page.
  if (item.type === 'Series') {
    return 'series';
  }

  if (item.type === 'Episode' || item.type === 'Season') {
    return seriesTargetForItem(item) ? 'series' : 'detail';
  }

  if (item.type === 'MusicAlbum') {
    return 'musicAlbum';
  }

  // Browsing into a folder beats opening a detail screen that would have
  // nothing on it. A view can put folders at its top level, and a tap on one
  // has to go somewhere.
  if (item.type && BROWSABLE_FOLDER_TYPES.includes(item.type)) {
    return 'library';
  }

  return 'detail';
};
