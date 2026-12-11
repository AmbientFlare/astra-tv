import React, {useCallback, useRef} from 'react';
import {
  getItemsPage,
  JellyfinMediaItem,
  JellyfinSortBy,
} from '../../services/jellyfin';
import type {ServerProfile} from '../../services/storage';
import type {AlphaKey} from './alphaIndex';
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
  totalCount: number;
  itemsStartIndex: number;
  /** The list and positions the items hook owns. */
  itemsRef: React.MutableRefObject<JellyfinMediaItem[]>;
  loadGenerationRef: React.MutableRefObject<number>;
  nextPageStartRef: React.MutableRefObject<number>;
  setItems: (items: JellyfinMediaItem[]) => void;
  setItemsStartIndex: (index: number) => void;
  setTotalCount: (count: number) => void;
  setLoading: (loading: boolean) => void;
  setFocusedIndex: (index: number) => void;
  setFocusedItem: (item: JellyfinMediaItem | null) => void;
  ensureDetails: (ids: string[]) => Promise<void>;
  /** Shared with the screen, which owns the mount. */
  mountedRef: React.MutableRefObject<boolean>;
  gridRef: React.MutableRefObject<any>;
  focusedCardRef: React.MutableRefObject<any>;
  focusAfterJumpRef: React.MutableRefObject<boolean>;
  setActiveLetter: (letter: AlphaKey) => void;
}

/**
 * Moves the grid to an offset in the library: focus on the card when it is
 * already loaded, otherwise a page read from there replaces the list.
 *
 * The last jump asked for wins. Moving down the A–Z bar asks for one letter
 * after another; a letter still loading, or a scroll still waiting to run,
 * belongs to an earlier press and is dropped, so it cannot throw the grid
 * back to a letter the user has already moved past.
 */
export const useLibraryJump = ({
  serverProfile,
  libraryId,
  libraryType,
  filterQuery,
  imageType,
  searchTerm,
  sortBy,
  sortDescending,
  totalCount,
  itemsStartIndex,
  itemsRef,
  loadGenerationRef,
  nextPageStartRef,
  setItems,
  setItemsStartIndex,
  setTotalCount,
  setLoading,
  setFocusedIndex,
  setFocusedItem,
  ensureDetails,
  mountedRef,
  gridRef,
  focusedCardRef,
  focusAfterJumpRef,
  setActiveLetter,
}: Options) => {
  const jumpRef = useRef(0);
  return useCallback(
    async (offset: number, letter?: AlphaKey, focusCard = true) => {
      if (totalCount <= 0) return;
      jumpRef.current += 1;
      const jump = jumpRef.current;
      const latest = () => jump === jumpRef.current;
      const target = Math.max(0, Math.min(offset, totalCount - 1));
      if (letter) setActiveLetter(letter);
      focusAfterJumpRef.current = focusCard;
      const local = target - itemsStartIndex;
      if (local >= 0 && local < itemsRef.current.length) {
        setFocusedIndex(local);
        setFocusedItem(itemsRef.current[local] ?? null);
        gridRef.current?.scrollToIndex({
          index: local,
          animated: false,
          viewPosition: 0,
        });
        if (focusCard)
          setTimeout(() => {
            if (latest()) focusedCardRef.current?.requestTVFocus?.();
          }, 100);
        return;
      }

      loadGenerationRef.current += 1;
      const generation = loadGenerationRef.current;
      setLoading(true);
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
            startIndex: target,
            limit: LIBRARY_PAGE_SIZE,
          },
        );
        if (
          !mountedRef.current ||
          generation !== loadGenerationRef.current ||
          !latest()
        )
          return;
        setItems(page.items);
        setItemsStartIndex(target);
        nextPageStartRef.current = target + page.items.length;
        setTotalCount(page.totalRecordCount);
        setFocusedIndex(0);
        setFocusedItem(page.items[0] ?? null);
        ensureDetails(detailPrefetchIds(page.items, 0));
        setTimeout(() => {
          if (!latest()) return;
          gridRef.current?.scrollToIndex({
            index: 0,
            animated: false,
            viewPosition: 0,
          });
        }, 80);
        if (focusCard)
          setTimeout(() => {
            if (latest()) focusedCardRef.current?.requestTVFocus?.();
          }, 120);
      } catch {
        if (latest()) focusAfterJumpRef.current = false;
        // The existing list remains visible; a later letter can retry.
      } finally {
        if (mountedRef.current && generation === loadGenerationRef.current)
          setLoading(false);
      }
    },
    [
      focusAfterJumpRef,
      focusedCardRef,
      gridRef,
      imageType,
      itemsRef,
      loadGenerationRef,
      mountedRef,
      nextPageStartRef,
      setActiveLetter,
      setFocusedIndex,
      setFocusedItem,
      setItems,
      setItemsStartIndex,
      setLoading,
      setTotalCount,
      ensureDetails,
      filterQuery,
      libraryId,
      libraryType,
      searchTerm,
      serverProfile,
      sortBy,
      sortDescending,
      totalCount,
      itemsStartIndex,
    ],
  );
};
