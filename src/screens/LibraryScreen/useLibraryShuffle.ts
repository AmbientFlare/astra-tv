import React, {useCallback, useRef, useState} from 'react';
import {t} from '../../i18n';
import {getItemDetails, getShuffleIds} from '../../services/jellyfin';
import type {GetItemsOptions} from '../../services/jellyfin/types';
import type {ServerProfile} from '../../services/storage';
import type {LibraryScope} from './libraryQuery';
import type {LibraryScreenProps} from './libraryScreenProps';
import {createShuffleSource} from './shuffleSource';
import {canShuffleLibrary, shufflePools} from './shufflePools';

interface Options {
  serverProfile: ServerProfile;
  libraryId?: string;
  libraryType?: string;
  scope?: LibraryScope;
  scopeParents: string[] | null;
  /** The filters the grid is showing; the search and sort are not used. */
  filterQuery: Partial<GetItemsOptions>;
  onPlayItem: LibraryScreenProps['onPlayItem'];
  mountedRef: React.MutableRefObject<boolean>;
  /** The grid has loaded and shows titles. */
  hasTitles: boolean;
}

/**
 * The library page's Shuffle: plays a random title from what the grid is
 * browsing at once, and hands the player the rest of a shuffled order, which
 * it extends as it goes and starts again once the library is played through.
 */
export const useLibraryShuffle = ({
  serverProfile,
  libraryId,
  libraryType,
  scope,
  scopeParents,
  filterQuery,
  onPlayItem,
  mountedRef,
  hasTitles,
}: Options) => {
  const [errorText, setErrorText] = useState<string | null>(null);
  const busyRef = useRef(false);

  const shuffle = useCallback(async () => {
    if (busyRef.current) {
      return;
    }
    busyRef.current = true;
    setErrorText(null);
    const {serverUrl, accessToken, userId} = serverProfile;
    try {
      const source = createShuffleSource({
        pools: shufflePools({
          libraryId,
          libraryType,
          scope,
          scopeParents,
          filterQuery,
        }),
        ask: (parentId, options) =>
          getShuffleIds(serverUrl, accessToken, userId, parentId, options),
      });
      const ids = await source.next();
      if (ids.length === 0) {
        throw new Error('Nothing to shuffle');
      }
      const first = await getItemDetails(
        serverUrl,
        accessToken,
        userId,
        ids[0],
      );
      if (mountedRef.current) {
        onPlayItem?.(first, {
          shuffleIds: ids,
          shuffleRepeat: true,
          shuffleSource: source,
        });
      }
    } catch (error) {
      console.warn('[Astra] Unable to start the library shuffle:', error);
      if (mountedRef.current) {
        setErrorText(t('library.shuffleFailed'));
      }
    } finally {
      busyRef.current = false;
    }
  }, [
    filterQuery,
    libraryId,
    libraryType,
    mountedRef,
    onPlayItem,
    scope,
    scopeParents,
    serverProfile,
  ]);

  // Offered once the grid shows titles, and never on a music library.
  const offered = hasTitles && canShuffleLibrary(libraryType, scope);
  return {onShuffle: offered ? shuffle : undefined, errorText};
};
