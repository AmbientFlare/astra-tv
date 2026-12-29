import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  dedupeItems,
  JellyfinLibrary,
  JellyfinMediaItem,
  JellyfinSortBy,
} from '../../services/jellyfin';
import type {ServerProfile} from '../../services/storage';
import {t} from '../../i18n';
import type {AlphaKey, AlphaOffsets} from './alphaIndex';
import {
  toItemsQuery,
  type LibraryFilters,
  type LibraryScope,
  type LibraryView,
} from './libraryQuery';
import {LIBRARY_PAGE_SIZE, useLibraryScope} from './libraryScope';
import {
  detailPrefetchIds,
  LIBRARY_RESTORE_LIMIT,
  useRememberSession,
  type LibrarySession,
} from './librarySessions';
import {useLibraryJump} from './useLibraryJump';
import {useLibraryPrevious} from './useLibraryPrevious';

interface Options {
  serverProfile: ServerProfile;
  libraryId?: string;
  libraryType?: string;
  scope?: LibraryScope;
  libraries: JellyfinLibrary[];
  hiddenLibraryIds: string[];
  /** The remembered grid this mount opened on, if any. */
  restored: LibrarySession | undefined;
  sessionId: string;
  sortBy: JellyfinSortBy;
  sortDescending: boolean;
  libraryFilters: LibraryFilters;
  view: LibraryView;
  searchTerm: string;
  imageType: 'Primary' | 'Thumb' | 'Banner';
  focusedIndex: number;
  setFocusedIndex: (index: number) => void;
  focusedItem: JellyfinMediaItem | null;
  setFocusedItem: (item: JellyfinMediaItem | null) => void;
  itemDetails: Record<string, JellyfinMediaItem>;
  ensureDetails: (ids: string[]) => Promise<void>;
  /** Shared with the screen, which owns the mount. */
  mountedRef: React.MutableRefObject<boolean>;
  gridRef: React.MutableRefObject<any>;
  focusedCardRef: React.MutableRefObject<any>;
  focusAfterJumpRef: React.MutableRefObject<boolean>;
  /** A new list drops the A-Z positions of the old one. */
  alphaGenerationRef: React.MutableRefObject<number>;
  alphaRequestRef: React.MutableRefObject<Promise<AlphaOffsets | null> | null>;
  setAlphaOffsets: (offsets: AlphaOffsets | null) => void;
  setActiveLetter: (letter: AlphaKey) => void;
}

export interface LibraryItems {
  items: JellyfinMediaItem[];
  /** Size of the whole library; `items` may hold only its first pages. */
  totalCount: number;
  isLoading: boolean;
  errorText: string | null;
  /** Where in the library `items` begins. */
  itemsStartIndex: number;
  /** What the grid asks the server for, apart from sort and search. */
  filterQuery: ReturnType<typeof toItemsQuery>;
  browseScope: {includeItemTypes: string | null; recursive: boolean};
  /** A cross-library view's libraries when some are hidden, else null. */
  scopeParents: string[] | null;
  /** The grid's page reader and read positions, for a play order to follow. */
  fetchPage: ReturnType<typeof useLibraryScope>['fetchPage'];
  cursorsRef: ReturnType<typeof useLibraryScope>['cursorsRef'];
  nextPageStartRef: React.MutableRefObject<number>;
  loadItems: (mounted?: boolean) => Promise<void>;
  loadNextPage: () => Promise<void>;
  /** The rows above the first one loaded, after a jump. */
  loadPreviousPage: (
    column: number,
    columns: number,
    stillWanted?: () => boolean,
  ) => Promise<void>;
  jumpToOffset: (
    offset: number,
    letter?: AlphaKey,
    focusCard?: boolean,
  ) => Promise<void>;
}

export const useLibraryItems = ({
  serverProfile,
  libraryId,
  libraryType,
  scope,
  libraries,
  hiddenLibraryIds,
  restored,
  sessionId,
  sortBy,
  sortDescending,
  libraryFilters,
  view,
  searchTerm,
  imageType,
  focusedIndex,
  setFocusedIndex,
  focusedItem,
  setFocusedItem,
  itemDetails,
  ensureDetails,
  mountedRef,
  gridRef,
  focusedCardRef,
  focusAfterJumpRef,
  alphaGenerationRef,
  alphaRequestRef,
  setAlphaOffsets,
  setActiveLetter,
}: Options): LibraryItems => {
  const [items, drawItems] = useState<JellyfinMediaItem[]>(
    restored?.items ?? [],
  );
  const [totalCount, setTotalCount] = useState(
    restored?.totalCount ?? restored?.items.length ?? 0,
  );
  const [isLoading, setLoading] = useState(!restored);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [itemsStartIndex, drawItemsStartIndex] = useState(
    restored?.itemsStartIndex ?? 0,
  );
  const nextPageStartRef = useRef(
    restored?.nextPageStartIndex ??
      (restored?.itemsStartIndex ?? 0) + (restored?.items.length ?? 0),
  );
  const restoredCursors = useRef(restored?.cursors ?? null).current;
  const {browseScope, cursorsRef, fetchPage, scopeParents} = useLibraryScope({
    serverProfile,
    libraryId,
    libraryType,
    scope,
    libraries,
    hiddenLibraryIds,
    restoredCursors,
  });
  /**
   * The card to hand focus to when the grid first draws. Fixed for the life of
   * the mount: `hasTVPreferredFocus` is only read as a card appears, and the
   * background refresh must not move focus out from under the user.
   */
  const initialFocusIndex = useRef(restored?.focusedIndex ?? 0).current;
  const initialStartIndex = useRef(restored?.itemsStartIndex ?? 0).current;
  /**
   * Cleared by the first load. While set, that load is a refresh of something
   * already on screen: no spinner, no reset to the top, and a failure leaves
   * the remembered grid up rather than replacing it with an error.
   */
  const refreshingRestoredRef = useRef(Boolean(restored));
  /**
   * Bumped by every full load, so a page that arrives after the sort or
   * filter changed is recognised as belonging to the old list and dropped.
   */
  const loadGenerationRef = useRef(0);
  const pageInFlightRef = useRef(false);
  /**
   * The list and where it starts, as of the last change rather than the last
   * redraw. A page can land before the one ahead of it has been drawn; built
   * on the drawn list, it would be dropped and never asked for again (#147).
   * Every change goes through the two setters below, which keep both in step.
   */
  const itemsRef = useRef(items);
  const itemsStartIndexRef = useRef(itemsStartIndex);
  const setItems = useCallback((next: JellyfinMediaItem[]) => {
    itemsRef.current = next;
    drawItems(next);
  }, []);
  const setItemsStartIndex = useCallback((index: number) => {
    itemsStartIndexRef.current = index;
    drawItemsStartIndex(index);
  }, []);

  useEffect(() => {
    if (!focusedItem && items.length > 0) {
      setFocusedItem(items[0]);
    }
  }, [focusedItem, items, setFocusedItem]);

  useRememberSession(sessionId, {
    cursors: cursorsRef.current,
    filters: libraryFilters,
    itemsStartIndex,
    nextPageStartIndex: nextPageStartRef.current,
    view,
    focusedIndex,
    itemDetails,
    items,
    searchTerm,
    sortBy,
    sortDescending,
    totalCount,
  });

  // What the grid asks the server for; the sort is passed alongside.
  const filterQuery = useMemo(() => {
    const query = toItemsQuery('name', true, libraryFilters);
    delete query.sortBy;
    delete query.sortDescending;
    return query;
  }, [libraryFilters]);

  const loadItems = useCallback(
    async (mounted = true) => {
      // True only for the first load after a restore: the grid is already on
      // screen and this call is refreshing it in place.
      const refreshingRestored = refreshingRestoredRef.current;
      refreshingRestoredRef.current = false;
      loadGenerationRef.current += 1;
      const generation = loadGenerationRef.current;
      alphaGenerationRef.current += 1;
      alphaRequestRef.current = null;

      // Jellyfin has no stable seed for SortBy=Random. Keep the already
      // fetched random pages when restoring this in-memory session.
      if (
        refreshingRestored &&
        sortBy === 'random' &&
        itemsRef.current.length
      ) {
        setLoading(false);
        return;
      }

      if (!refreshingRestored) {
        setLoading(true);
      }
      setErrorText(null);
      setAlphaOffsets(null);

      try {
        // A refresh re-fetches as far as the user had already scrolled, so
        // the remembered card is still in the list it comes back with --
        // up to LIBRARY_RESTORE_LIMIT. Deeper than that, only the first page
        // is refreshed and the remembered pages behind it are kept.
        const keepsRememberedTail =
          refreshingRestored && initialFocusIndex + 1 > LIBRARY_RESTORE_LIMIT;
        const limit =
          refreshingRestored && !keepsRememberedTail
            ? Math.max(LIBRARY_PAGE_SIZE, initialFocusIndex + 1)
            : LIBRARY_PAGE_SIZE;
        const remembered = itemsRef.current;
        const startIndex = refreshingRestored ? initialStartIndex : 0;
        const {page, cursors} = await fetchPage(
          {
            ...filterQuery,
            limit,
            imageType,
            searchTerm,
            sortBy,
            sortDescending,
            startIndex,
          },
          true,
        );
        // Only a full page proves there is more beyond it; a short one means
        // the library shrank and the remembered tail is gone with it.
        const results =
          keepsRememberedTail && page.items.length === limit
            ? (() => {
                const freshIds = new Set(page.items.map((item) => item.id));
                return page.items.concat(
                  remembered
                    .slice(page.items.length)
                    .filter((item) => !freshIds.has(item.id)),
                );
              })()
            : page.items;

        if (mounted && generation === loadGenerationRef.current) {
          // A refresh keeps the user where they were, clamped in case the
          // library shrank while they were away. Any other load -- a sort or
          // filter change -- is a new list, and starts at the top.
          const index = refreshingRestored
            ? Math.min(initialFocusIndex, Math.max(results.length - 1, 0))
            : 0;

          // Past a kept tail the split view reads on from where it had.
          cursorsRef.current =
            keepsRememberedTail && results !== page.items
              ? restoredCursors
              : cursors;
          // Copies of a title from another server show once; the server's
          // own offsets still count them, so paging reads on from there.
          const shown = dedupeItems(results);
          setItems(shown);
          setItemsStartIndex(startIndex);
          nextPageStartRef.current = startIndex + results.length;
          setTotalCount(Math.max(page.totalRecordCount, shown.length));
          setFocusedIndex(index);
          setFocusedItem(results[index] ?? null);
          ensureDetails(detailPrefetchIds(results, index));
          setAlphaOffsets(null);
        }
      } catch (error) {
        // A failed refresh of a restored grid is silent: what is on screen is
        // a moment old and still true, and replacing it with an error message
        // would be a worse answer than the one already there.
        if (mounted && !refreshingRestored) {
          setErrorText(
            error instanceof Error ? error.message : t('library.loadFailed'),
          );
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    },
    [
      alphaGenerationRef,
      cursorsRef,
      alphaRequestRef,
      imageType,
      setAlphaOffsets,
      setFocusedIndex,
      setFocusedItem,
      ensureDetails,
      fetchPage,
      filterQuery,
      initialFocusIndex,
      initialStartIndex,
      restoredCursors,
      searchTerm,
      setItems,
      setItemsStartIndex,
      sortBy,
      sortDescending,
    ],
  );

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  /**
   * Appends the next page. One at a time, and only while the list it extends
   * is still the current one.
   */
  const loadNextPage = useCallback(async () => {
    const startIndex = nextPageStartRef.current;
    if (pageInFlightRef.current || isLoading || startIndex >= totalCount) {
      return;
    }

    pageInFlightRef.current = true;
    const generation = loadGenerationRef.current;
    try {
      const {page, cursors} = await fetchPage(
        {
          ...filterQuery,
          imageType,
          limit: LIBRARY_PAGE_SIZE,
          searchTerm,
          sortBy,
          sortDescending,
          startIndex,
        },
        false,
      );

      if (!mountedRef.current || generation !== loadGenerationRef.current) {
        return;
      }
      cursorsRef.current = cursors;
      nextPageStartRef.current = startIndex + page.items.length;

      // Items already shown are skipped: an item added on the server
      // between pages shifts the next page by one, and a copy of a title
      // from another server would show it twice.
      const shown = itemsRef.current.concat(
        dedupeItems(page.items, itemsRef.current),
      );
      setItems(shown);
      // A short page means the library ended early; trust what came back.
      setTotalCount(
        page.items.length < LIBRARY_PAGE_SIZE
          ? itemsStartIndexRef.current + shown.length
          : page.totalRecordCount,
      );
    } catch {
      // Left for the next focus move near the end to try again.
    } finally {
      pageInFlightRef.current = false;
    }
  }, [
    cursorsRef,
    imageType,
    mountedRef,
    fetchPage,
    filterQuery,
    isLoading,
    setItems,
    searchTerm,
    sortBy,
    sortDescending,
    totalCount,
  ]);

  const jumpToOffset = useLibraryJump({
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
  });

  const loadPreviousPage = useLibraryPrevious({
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
  });

  return {
    items,
    totalCount,
    isLoading,
    errorText,
    itemsStartIndex,
    filterQuery,
    browseScope,
    scopeParents,
    fetchPage,
    cursorsRef,
    nextPageStartRef,
    loadItems,
    loadNextPage,
    loadPreviousPage,
    jumpToOffset,
  };
};
