import React, {useCallback, useEffect, useRef} from 'react';
import type {JellyfinMediaItem} from '../../services/jellyfin';
import {
  letterForIndex,
  letterOfName,
  type AlphaKey,
  type AlphaOffsets,
} from './alphaIndex';
import {detailPrefetchIds} from './librarySessions';

/** Rows of cards left below focus at which the next page is fetched. */
const PAGE_AHEAD_ROWS = 4;

interface Options {
  items: JellyfinMediaItem[];
  itemsStartIndex: number;
  columns: number;
  alphaVisible: boolean;
  alphaOffsets: AlphaOffsets | null;
  sortDescending: boolean;
  setFocusedIndex: (index: number) => void;
  setFocusedItem: (item: JellyfinMediaItem) => void;
  setActiveLetter: (letter: AlphaKey) => void;
  loadNextPage: () => Promise<void>;
  ensureDetails: (ids: string[]) => Promise<void>;
  queueBackdrop: (url?: string) => void;
  mountedRef: React.MutableRefObject<boolean>;
}

/**
 * What moving focus onto a card sets going: the position and the A-Z letter
 * at once, the next page when the end is near, and -- once focus settles --
 * the item's details and its backdrop.
 */
export const useCardFocus = ({
  items,
  itemsStartIndex,
  columns,
  alphaVisible,
  alphaOffsets,
  sortDescending,
  setFocusedIndex,
  setFocusedItem,
  setActiveLetter,
  loadNextPage,
  ensureDetails,
  queueBackdrop,
  mountedRef,
}: Options) => {
  const settleRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (settleRef.current) {
        clearTimeout(settleRef.current);
      }
    },
    [],
  );

  return useCallback(
    (item: JellyfinMediaItem, index: number) => {
      setFocusedIndex(index);
      if (alphaVisible) {
        setActiveLetter(
          alphaOffsets
            ? letterForIndex(
                alphaOffsets,
                itemsStartIndex + index,
                sortDescending,
              )
            : letterOfName(item.name),
        );
      }
      if (index >= items.length - columns * PAGE_AHEAD_ROWS) {
        loadNextPage();
      }
      queueBackdrop(item.backdropUrl ?? item.imageUrl);
      if (settleRef.current) {
        clearTimeout(settleRef.current);
      }
      settleRef.current = setTimeout(() => {
        settleRef.current = null;
        if (mountedRef.current) {
          setFocusedItem(item);
          // Deliberately on the settle rather than on every focus change: a
          // fast scroll should queue one window of requests, not one per card
          // it passes through.
          ensureDetails(detailPrefetchIds(items, index));
        }
      }, 150);
    },
    [
      alphaOffsets,
      alphaVisible,
      columns,
      ensureDetails,
      items,
      itemsStartIndex,
      loadNextPage,
      mountedRef,
      queueBackdrop,
      setActiveLetter,
      setFocusedIndex,
      setFocusedItem,
      sortDescending,
    ],
  );
};
