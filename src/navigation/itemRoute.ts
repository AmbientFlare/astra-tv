/**
 * Which detail screen an item belongs on.
 *
 * A view can hand back any item type it likes — a row of episodes, a mix of
 * series and movies, whatever the server groups together — so the type on the
 * item decides the destination rather than the row it was tapped in.
 */
export type DetailRoute = 'detail' | 'episodeDetail' | 'library' | 'musicAlbum';

/**
 * Item types that hold other items but have no detail screen of their own.
 * Series and Season are folders too, but the detail screen renders their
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

export const detailRouteForItem = (item: {
  isFolder?: boolean;
  type?: string;
}): DetailRoute => {
  if (item.type === 'Episode') {
    return 'episodeDetail';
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
