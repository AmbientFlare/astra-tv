import React, {useCallback} from 'react';
import {
  dedupeItems,
  getItemsPage,
  JellyfinMediaItem,
  JellyfinSortBy,
} from '../../services/jellyfin';
import type {ServerProfile} from '../../services/storage';
import {LIBRARY_PAGE_SIZE, libraryBrowseScope} from './libraryScope';
import {detailPrefetchIds} from './librarySessions';
import type {toItemsQuery} from './libraryQuery';

interface Options {
  serverProfile: ServerProfile;
  libraryId?: string;
  libraryType?: string;
  filterQuery: ReturnType<typeof toItemsQuery>;
  imageType: 'Primary' | 'Thumb' | 'Banner';
  searchTerm: string;
  sortBy: JellyfinSortBy;
  sortDescending: boolean;
  itemsStartIndex: number;
  /** The list and positions the items hook owns. */
  itemsRef: React.MutableRefObject<JellyfinMediaItem[]>;
  loadGenerationRef: React.MutableRefObject<number>;
  pageInFlightRef: React.MutableRefObject<boolean>;
  setItems: React.Dispatch<React.SetStateAction<JellyfinMediaItem[]>>;
  setItemsStartIndex: (index: number) => void;
  setFocusedIndex: (index: number) => void;
  setFocusedItem: (item: JellyfinMediaItem | null) => void;
  ensureDetails: (ids: string[]) => Promise<void>;
  /** Shared with the screen, which owns the mount. */
  mountedRef: React.MutableRefObject<boolean>;
  gridRef: React.MutableRefObject<any>;
  focusedCardRef: React.MutableRefObject<any>;
}

/** Time for the longer list to lay out before it scrolls and takes focus. */
const SETTLE_MS = 80;

/**
 * The rows before the first one loaded. After a jump to a letter the grid
 * starts at that letter; UP on its top row brings in the rows above and
 * moves to the poster straight up, as if they had been there all along.
 *
 * Whole rows only, so every poster keeps its column. Dropped if the list
 * changed, or focus went elsewhere, while they were on their way.
 */
export const useLibraryPrevious = ({
  serverProfile,
  libraryId,
  libraryType,
  filterQuery,
  imageType,
  searchTerm,
  sortBy,
  sortDescending,
  itemsStartIndex,
  itemsRef,
  loadGenerationRef,
  pageInFlightRef,
  setItems,
  setItemsStartIndex,
  setFocusedIndex,
  setFocusedItem,
  ensureDetails,
  mountedRef,
  gridRef,
  focusedCardRef,
}: Options) =>
  useCallback(
    async (
      column: number,
      columns: number,
      stillWanted: () => boolean = () => true,
    ) => {
      const end = itemsStartIndex;
      if (end <= 0 || pageInFlightRef.current) return;
      const rows = Math.max(1, Math.floor(LIBRARY_PAGE_SIZE / columns));
      const start = Math.max(0, end - rows * columns);
      const generation = loadGenerationRef.current;
      const firstId = itemsRef.current[0]?.id;
      pageInFlightRef.current = true;
      try {
        const page = await getItemsPage(
          serverProfile.serverUrl,
          serverProfile.accessToken,
          libraryId ?? '',
          serverProfile.userId,
          {
            ...filterQuery,
            imageType,
            ...libraryBrowseScope(libraryType),
            searchTerm,
            sortBy,
            sortDescending,
            startIndex: start,
            limit: end - start,
          },
        );
        if (
          !mountedRef.current ||
          generation !== loadGenerationRef.current ||
          itemsRef.current[0]?.id !== firstId ||
          !stillWanted()
        )
          return;
        const earlier = dedupeItems(page.items, itemsRef.current);
        if (!earlier.length) return;
        const target = Math.max(0, earlier.length + column - columns);
        setItems((current) => earlier.concat(current));
        setItemsStartIndex(end - earlier.length);
        setFocusedIndex(target);
        setFocusedItem(earlier[target] ?? null);
        ensureDetails(detailPrefetchIds(earlier, target));
        setTimeout(() => {
          gridRef.current?.scrollToIndex({
            index: target,
            animated: false,
            viewPosition: 0.5,
          });
          setTimeout(
            () => focusedCardRef.current?.requestTVFocus?.(),
            SETTLE_MS,
          );
        }, SETTLE_MS);
      } catch {
        // UP again tries again.
      } finally {
        pageInFlightRef.current = false;
      }
    },
    [
      ensureDetails,
      filterQuery,
      focusedCardRef,
      gridRef,
      imageType,
      itemsRef,
      itemsStartIndex,
      libraryId,
      libraryType,
      loadGenerationRef,
      mountedRef,
      pageInFlightRef,
      searchTerm,
      serverProfile,
      setFocusedIndex,
      setFocusedItem,
      setItems,
      setItemsStartIndex,
      sortBy,
      sortDescending,
    ],
  );
