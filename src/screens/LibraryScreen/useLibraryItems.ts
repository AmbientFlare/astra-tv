import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  getItemsPage,
  JellyfinGenre,
  JellyfinLibrary,
  JellyfinMediaItem,
  JellyfinSortBy,
} from '../../services/jellyfin';
import {
  newestFirst,
  scopeParentIds,
} from '../../services/jellyfin/libraryScope';
import type {GetItemsOptions} from '../../services/jellyfin/types';
import type {ServerProfile} from '../../services/storage';
import {t} from '../../i18n';
import type {AlphaKey, AlphaOffsets} from './alphaIndex';
import {
  pageAcrossLibraries,
  toItemsQuery,
  type LibraryFilters,
  type LibraryScope,
  type LibraryView,
  type ScopeCursors,
} from './libraryQuery';
import {
  detailPrefetchIds,
  librarySessions,
  LIBRARY_RESTORE_LIMIT,
  LIBRARY_SESSION_LIMIT,
  type LibrarySession,
} from './librarySessions';

/**
 * Items per library request. Asking for a whole library at once meant one
 * multi-megabyte response for a big collection, and parsing it on the JS
 * thread was long enough for the system to kill the app as unresponsive.
 */
const LIBRARY_PAGE_SIZE = 100;

/**
 * What a library grid asks the server for. Movie and TV libraries are searched
 * through every folder for their movies or series, the way Jellyfin's own
 * apps do: a library whose files sit in plain subfolders has only folders at
 * its top level, so a top-level-only search showed a handful of its films.
 * A view whose CollectionType we do not recognise is browsed at its top
 * level with no type filter, so whatever the server chose to put there is
 * what the grid shows.
 */
export const libraryBrowseScope = (libraryType?: string) =>
  libraryType === 'tvshows'
    ? {includeItemTypes: 'Series', recursive: true}
    : libraryType === 'movies'
    ? {includeItemTypes: 'Movie', recursive: true}
    : {includeItemTypes: null, recursive: false};

/**
 * Collection types whose own items are never movies or shows: a
 * cross-library view does not ask them.
 */
const NOT_IN_SCOPE = new Set([
  'boxsets',
  'books',
  'livetv',
  'music',
  'musicvideos',
  'photos',
  'playlists',
]);

/**
 * How a page merged from several libraries is ordered. The server orders
 * each library's share; this puts the shares in one order for the sorts the
 * page carries the field for. Others keep each library's order.
 */
const scopeCompare = (
  sortBy: JellyfinSortBy | undefined,
  descending: boolean | undefined,
): ((a: JellyfinMediaItem, b: JellyfinMediaItem) => number) | undefined => {
  const sign = descending ? -1 : 1;
  if (sortBy === 'name') {
    return (a, b) =>
      sign * a.name.localeCompare(b.name, undefined, {sensitivity: 'base'});
  }
  if (sortBy === 'dateAdded') {
    return (a, b) => -sign * newestFirst(a, b);
  }
  return undefined;
};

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
  genre: JellyfinGenre | null;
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
  loadItems: (mounted?: boolean) => Promise<void>;
  loadNextPage: () => Promise<void>;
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
  genre,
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
  const [items, setItems] = useState<JellyfinMediaItem[]>(
    restored?.items ?? [],
  );
  const [totalCount, setTotalCount] = useState(
    restored?.totalCount ?? restored?.items.length ?? 0,
  );
  const [isLoading, setLoading] = useState(!restored);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [itemsStartIndex, setItemsStartIndex] = useState(
    restored?.itemsStartIndex ?? 0,
  );
  const nextPageStartRef = useRef(
    restored?.nextPageStartIndex ??
      (restored?.itemsStartIndex ?? 0) + (restored?.items.length ?? 0),
  );
  const cursorsRef = useRef<ScopeCursors | null>(restored?.cursors ?? null);
  const restoredCursors = useRef(restored?.cursors ?? null).current;

  // Strings, not the arrays: the navigator builds the scope and its inputs
  // fresh on every render, and a load must not rerun for an equal one.
  const scopeTypes = scope ? scope.itemTypes.join(',') : null;
  const librariesKey = libraries
    .map(({id, type}) => `${id}:${type ?? ''}`)
    .join('|');
  const hiddenKey = hiddenLibraryIds.join(',');
  const scopeParentsKey = useMemo(() => {
    if (scopeTypes === null) {
      return null;
    }
    const ids = scopeParentIds(libraries, hiddenLibraryIds);
    return ids === null
      ? null
      : ids
          .filter((id) => {
            const type = libraries.find((library) => library.id === id)?.type;
            return !NOT_IN_SCOPE.has(type?.toLowerCase() ?? '');
          })
          .join(',');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeTypes, librariesKey, hiddenKey]);
  const browseScope = useMemo(
    () =>
      scopeTypes === null
        ? libraryBrowseScope(libraryType)
        : {includeItemTypes: scopeTypes, recursive: true},
    [libraryType, scopeTypes],
  );

  /**
   * One page of whatever this view shows: its library, every library at once,
   * or -- when some are hidden -- each visible library's share merged. The
   * split view's read positions come back with the page; the caller keeps
   * them only when the page is still the current list's.
   */
  const fetchPage = useCallback(
    async (
      options: GetItemsOptions,
      fresh: boolean,
    ): Promise<{
      page: {items: JellyfinMediaItem[]; totalRecordCount: number};
      cursors: ScopeCursors | null;
    }> => {
      const query = {...options, ...browseScope};
      if (scopeParentsKey === null) {
        const page = await getItemsPage(
          serverProfile.serverUrl,
          serverProfile.accessToken,
          scopeTypes === null ? libraryId ?? '' : '',
          serverProfile.userId,
          query,
        );
        return {page, cursors: null};
      }
      return pageAcrossLibraries(
        scopeParentsKey ? scopeParentsKey.split(',') : [],
        (parentId, startIndex, limit) =>
          getItemsPage(
            serverProfile.serverUrl,
            serverProfile.accessToken,
            parentId,
            serverProfile.userId,
            {...query, startIndex, limit},
          ),
        fresh ? null : cursorsRef.current,
        options.limit ?? LIBRARY_PAGE_SIZE,
        scopeCompare(options.sortBy, options.sortDescending),
      );
    },
    [browseScope, libraryId, scopeParentsKey, scopeTypes, serverProfile],
  );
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
  const itemsRef = useRef(items);
  itemsRef.current = items;

  useEffect(() => {
    if (!focusedItem && items.length > 0) {
      setFocusedItem(items[0]);
    }
  }, [focusedItem, items, setFocusedItem]);

  // Remember where this library was left, so the next mount can pick it up.
  // Written on every change rather than on unmount: the navigation stack
  // unmounts this screen without warning, and a cleanup that read stale
  // closure state would remember the wrong card.
  useEffect(() => {
    if (items.length === 0) {
      return;
    }

    librarySessions.set(sessionId, {
      cursors: cursorsRef.current,
      filters: libraryFilters,
      itemsStartIndex,
      nextPageStartIndex: nextPageStartRef.current,
      view,
      focusedIndex,
      genre,
      itemDetails,
      items,
      searchTerm,
      sortBy,
      sortDescending,
      totalCount,
    });

    if (librarySessions.size > LIBRARY_SESSION_LIMIT) {
      const oldest = librarySessions.keys().next();
      if (!oldest.done) {
        librarySessions.delete(oldest.value);
      }
    }
  }, [
    libraryFilters,
    focusedIndex,
    genre,
    itemDetails,
    itemsStartIndex,
    isLoading,
    items,
    sessionId,
    searchTerm,
    sortBy,
    sortDescending,
    totalCount,
    view,
  ]);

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
            ? page.items.concat(
                remembered
                  .slice(page.items.length)
                  .filter(
                    (item) => !page.items.some((fresh) => fresh.id === item.id),
                  ),
              )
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
          setItems(results);
          setItemsStartIndex(startIndex);
          nextPageStartRef.current = startIndex + results.length;
          setTotalCount(Math.max(page.totalRecordCount, results.length));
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
    const loaded = itemsRef.current.length;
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

      setItems((current) => {
        // Only extend the list this page was asked for. Ids already present
        // are skipped: an item added on the server between pages shifts the
        // next page by one, and a duplicate key would confuse the grid.
        if (current.length !== loaded) {
          return current;
        }
        const seen = new Set(current.map((item) => item.id));
        return current.concat(page.items.filter((item) => !seen.has(item.id)));
      });
      // A short page means the library ended early; trust what came back.
      setTotalCount(
        page.items.length < LIBRARY_PAGE_SIZE
          ? itemsStartIndex + loaded + page.items.length
          : page.totalRecordCount,
      );
    } catch {
      // Left for the next focus move near the end to try again.
    } finally {
      pageInFlightRef.current = false;
    }
  }, [
    imageType,
    mountedRef,
    fetchPage,
    filterQuery,
    isLoading,
    itemsStartIndex,
    searchTerm,
    sortBy,
    sortDescending,
    totalCount,
  ]);

  const jumpToOffset = useCallback(
    async (offset: number, letter?: AlphaKey, focusCard = true) => {
      if (totalCount <= 0) return;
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
          setTimeout(() => focusedCardRef.current?.requestTVFocus?.(), 100);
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
        if (!mountedRef.current || generation !== loadGenerationRef.current)
          return;
        setItems(page.items);
        setItemsStartIndex(target);
        nextPageStartRef.current = target + page.items.length;
        setTotalCount(page.totalRecordCount);
        setFocusedIndex(0);
        setFocusedItem(page.items[0] ?? null);
        ensureDetails(detailPrefetchIds(page.items, 0));
        setTimeout(() => {
          gridRef.current?.scrollToIndex({
            index: 0,
            animated: false,
            viewPosition: 0,
          });
        }, 80);
        if (focusCard)
          setTimeout(() => focusedCardRef.current?.requestTVFocus?.(), 120);
      } catch {
        focusAfterJumpRef.current = false;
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
      mountedRef,
      setActiveLetter,
      setFocusedIndex,
      setFocusedItem,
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

  return {
    items,
    totalCount,
    isLoading,
    errorText,
    itemsStartIndex,
    filterQuery,
    browseScope,
    loadItems,
    loadNextPage,
    jumpToOffset,
  };
};
