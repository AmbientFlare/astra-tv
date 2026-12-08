import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {FlatList, ScrollView, StyleSheet, Text, View} from 'react-native';
import {FlashList} from '@shopify/flash-list';
import {
  TVFocusGuideView,
  useTVEventHandler,
} from '@amazon-devices/react-native-kepler';
import {FocusableItem} from '../../components/FocusableItem';
import {FocusedBackdrop} from '../../components/FocusedBackdrop';
import {LibraryInfoPanel} from '../../components/LibraryInfoPanel';
import {LoadingOrError} from '../../components/LoadingOrError';
import {
  channelItemLabel,
  formatUnplayedBadge,
} from '../../components/MediaCard';
import {PreferenceRadioGroup} from '../../components/PreferenceRadioGroup';
import {TVTextInput} from '../../components/TVTextInput';
import {
  getItemDetails,
  getItemsPage,
  getLibraryGenres,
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
import {normalizeKeyEvent} from '../../hooks/useRemoteInput';
import {onMemoryTrim} from '../../services/memoryTrim';
import {resolveQuickPlay} from '../../services/quickPlay';
import {
  DisplayPreferences,
  getDisplayPreferences,
  ServerProfile,
  setDisplayPreferences,
} from '../../services/storage';
import {t} from '../../i18n';
import {colors} from '../../theme';
import {AstraStage} from '@astra/home-native';
import {HomeCard} from '../HomeScreen/HomeCard';
import {toStageItem} from '../HomeScreen/stageItem';
import {
  ALPHA_KEYS,
  fetchAlphaOffsets,
  letterForIndex,
  type AlphaKey,
  type AlphaOffsets,
} from './alphaIndex';
import {
  initialLibraryState,
  pageAcrossLibraries,
  sameEntryState,
  sessionKey,
  toItemsQuery,
  type LibraryFilters,
  type LibraryInitialSort,
  type LibraryScope,
  type LibraryView,
  type ScopeCursors,
} from './libraryQuery';

interface LibraryScreenProps {
  /** The library shown; left out for a cross-library view. */
  libraryId?: string;
  libraryName?: string;
  libraryType?: string;
  /** Every visible library at once, narrowed to item types. */
  scope?: LibraryScope;
  /** Sort and filters the entry point opens on, for this visit only. */
  initialSort?: LibraryInitialSort;
  initialFilters?: Partial<LibraryFilters>;
  /** Kept out of a cross-library view. */
  hiddenLibraryIds?: string[];
  libraries?: JellyfinLibrary[];
  menuVisible: boolean;
  onMenuVisibleChange: (visible: boolean) => void;
  onSelectItem?: (item: JellyfinMediaItem) => void;
  /** Play on a focused card: starts it without opening the details page. */
  onPlayItem?: (item: JellyfinMediaItem) => void;
  /**
   * Offered Play/Pause first. Returns true when something else (music) took
   * the key, and then nothing starts.
   */
  onTransportKey?: () => boolean;
  serverProfile: ServerProfile;
}

const sortOptions = (): Array<{label: string; value: JellyfinSortBy}> => [
  {label: t('settings.name'), value: 'name'},
  {label: t('library.random'), value: 'random'},
  {label: t('library.dateAdded'), value: 'dateAdded'},
  {label: t('library.releaseDate'), value: 'releaseDate'},
  {label: t('library.rating'), value: 'rating'},
];

const sortOrderOptions = () => [
  {label: t('library.ascending'), value: false},
  {label: t('library.descending'), value: true},
];

const filterOptions = () => [
  {label: t('library.all'), value: false},
  {label: t('library.unwatchedOnly'), value: true},
];

const favoriteOptions = () => [
  {label: t('library.all'), value: false},
  {label: t('library.favoritesOnly'), value: true},
];

const imageSizeOptions = (): Array<{
  label: string;
  value: DisplayPreferences['imageSize'];
}> => [
  {label: t('settings.small'), value: 'small'},
  {label: t('settings.medium'), value: 'medium'},
  {label: t('settings.large'), value: 'large'},
];

const imageTypeOptions = (): Array<{
  label: string;
  value: DisplayPreferences['imageType'];
}> => [
  {label: t('settings.poster'), value: 'Primary'},
  {label: t('settings.thumb'), value: 'Thumb'},
  {label: t('settings.banner'), value: 'Banner'},
];

const imageSizeScale: Record<DisplayPreferences['imageSize'], number> = {
  large: 1.25,
  medium: 1,
  small: 0.75,
};

/**
 * How far either side of the focused card to fetch details ahead of focus.
 * Two rows in each direction: enough that walking the grid at D-pad speed
 * lands on something already fetched, and small enough that scrolling the
 * length of a library does not queue hundreds of requests.
 */
const DETAIL_PREFETCH_RADIUS = 6;

/**
 * Upper bound on cached per-item details. Each is roughly 10KB, so this is a
 * couple of megabytes at worst; entries are evicted in insertion order.
 */
const DETAIL_CACHE_LIMIT = 240;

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
 * Shortest search the grid sends. One letter matches most of a library, which
 * is a slower way to show what the unfiltered grid already shows.
 */
export const LIBRARY_SEARCH_MIN_LENGTH = 2;

/** Typing pause before the grid is searched, so each letter is not a request. */
const SEARCH_DEBOUNCE_MS = 400;

/** The search the grid should run for what is in the field, or '' for none. */
export const librarySearchTerm = (draft: string) => {
  const trimmed = draft.trim();
  return trimmed.length >= LIBRARY_SEARCH_MIN_LENGTH ? trimmed : '';
};

/** Rows of cards left below focus at which the next page is fetched. */
const PAGE_AHEAD_ROWS = 4;

/** Gap between cards and rows. */
const GRID_GAP = 8;

/**
 * What a library grid looked like when it was last left. The navigation stack
 * renders only the current route, so opening an item unmounts LibraryScreen
 * and every piece of its state goes with it -- which is why backing out used
 * to land on the first card at the top of the list. Holding the session here,
 * outside the component, lets the remount draw the same grid at the same
 * place with the same card focused, and refresh behind it rather than behind
 * a spinner.
 *
 * Module-level rather than persisted: this is where the user was a moment
 * ago, not a preference, and it should not outlive the app.
 */
interface LibrarySession {
  items: JellyfinMediaItem[];
  /** Size of the whole library; `items` may hold only its first pages. */
  totalCount: number;
  itemDetails: Record<string, JellyfinMediaItem>;
  sortBy: JellyfinSortBy;
  sortDescending: boolean;
  filters: LibraryFilters;
  view: LibraryView;
  itemsStartIndex: number;
  nextPageStartIndex: number;
  /** The applied search, '' for none. */
  searchTerm: string;
  genre: JellyfinGenre | null;
  focusedIndex: number;
  /** How far each library of a split cross-library view had been read. */
  cursors: ScopeCursors | null;
}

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

/** Which overlay the Menu panel slot is showing. */
type LibraryPanel = 'options' | 'search' | 'genre';

/** Keyed by library id. A handful of libraries at most. */
const librarySessions = new Map<string, LibrarySession>();

/** Enough for every library on a server, and a bound in case it is not. */
const LIBRARY_SESSION_LIMIT = 12;

/**
 * How deep a remembered grid is refreshed when it comes back on screen, in
 * items, and how much of one survives the app going to the background.
 *
 * The refresh used to re-fetch every page the viewer had scrolled past in
 * one request of `focusedIndex + 1` items. For a card a few thousand deep
 * into a big library that is exactly the multi-megabyte response, parsed on
 * the JS thread, that the paging exists to avoid. Past this depth only the
 * first page is refreshed and the remembered pages behind it are kept as
 * they were: a moment old, but on screen at once and at the same card.
 *
 * In the background the same bound caps what each remembered grid holds, so
 * a dozen deep grids cannot be the allocation that gets Astra killed on a
 * 1 GB stick. A viewer who was deeper than this comes back to the last kept
 * card rather than to a spinner.
 */
export const LIBRARY_RESTORE_LIMIT = 500;

/**
 * Remembered grids are a convenience. In the background each keeps its list
 * and place, cut to LIBRARY_RESTORE_LIMIT items, but loses its detail cache,
 * the bulk of it (see DETAIL_CACHE_LIMIT); on a memory warning they all go.
 */
onMemoryTrim((level) => {
  if (level === 'critical') {
    librarySessions.clear();
    return;
  }
  librarySessions.forEach((session, id) => {
    const items = session.items.slice(0, LIBRARY_RESTORE_LIMIT);
    librarySessions.set(id, {
      ...session,
      focusedIndex: Math.min(
        session.focusedIndex,
        Math.max(items.length - 1, 0),
      ),
      itemDetails: {},
      items,
    });
  });
});

/** Test seam: drops every remembered grid. */
export const resetLibrarySessions = () => {
  librarySessions.clear();
};

/**
 * Item ids to fill in around a focused card: the card itself first, then its
 * neighbours outward, forward before backward. Whichever way focus moves
 * next, the nearest cards are the ones already fetched, and the panel is
 * complete by the time it is looked at.
 */
export const detailPrefetchIds = (
  items: JellyfinMediaItem[],
  index: number,
) => {
  const ids: string[] = [];
  const add = (at: number) => {
    const item = items[at];
    if (item) {
      ids.push(item.id);
    }
  };

  add(index);
  for (let offset = 1; offset <= DETAIL_PREFETCH_RADIUS; offset += 1) {
    add(index + offset);
    add(index - offset);
  }

  return ids;
};

const NO_IDS: string[] = [];
const NO_LIBRARIES: JellyfinLibrary[] = [];

export const LibraryScreen = ({
  libraryId,
  libraryName,
  libraryType,
  scope,
  initialSort,
  initialFilters,
  hiddenLibraryIds = NO_IDS,
  libraries = NO_LIBRARIES,
  menuVisible,
  onMenuVisibleChange,
  onSelectItem,
  onPlayItem,
  onTransportKey,
  serverProfile,
}: LibraryScreenProps) => {
  // Populated when this library has been browsed already in this run of the
  // app; the screen then opens on the grid the user left instead of a
  // spinner. `key={libraryId}` in the navigator guarantees a remount per
  // library, so this is read once and stays the right session for this mount.
  //
  // An entry point that names a sort or filter the session was not left on
  // opens a new list: the remembered grid was ordered another way.
  const sessionId = sessionKey(libraryId, scope);
  const entry = useRef(
    (() => {
      const session = librarySessions.get(sessionId);
      const state = initialLibraryState(session, initialSort, initialFilters);
      return {
        state,
        session:
          session && sameEntryState(session, state) ? session : undefined,
      };
    })(),
  ).current;
  const restored = entry.session;

  const [items, setItems] = useState<JellyfinMediaItem[]>(
    restored?.items ?? [],
  );
  const [totalCount, setTotalCount] = useState(
    restored?.totalCount ?? restored?.items.length ?? 0,
  );
  const [isLoading, setLoading] = useState(!restored);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<JellyfinSortBy>(entry.state.sortBy);
  const [sortDescending, setSortDescending] = useState(
    entry.state.sortDescending,
  );
  const [libraryFilters, setLibraryFilters] = useState<LibraryFilters>(
    entry.state.filters,
  );
  const filterUnwatched = libraryFilters.watched === 'unwatched';
  const filterFavorites = libraryFilters.favorites;
  const filterFourKHdr = libraryFilters.quality === '4k';
  const setFilterUnwatched = (next: boolean | ((value: boolean) => boolean)) =>
    setLibraryFilters((current) => ({
      ...current,
      watched: (
        typeof next === 'function'
          ? next(current.watched === 'unwatched')
          : next
      )
        ? 'unwatched'
        : 'all',
    }));
  const setFilterFavorites = (next: boolean | ((value: boolean) => boolean)) =>
    setLibraryFilters((current) => ({
      ...current,
      favorites: typeof next === 'function' ? next(current.favorites) : next,
    }));
  const setFilterFourKHdr = (next: boolean | ((value: boolean) => boolean)) =>
    setLibraryFilters((current) => ({
      ...current,
      quality: (
        typeof next === 'function' ? next(current.quality === '4k') : next
      )
        ? '4k'
        : 'any',
    }));
  const [view, setView] = useState<LibraryView>(restored?.view ?? 'posters');
  const [gridWidth, setGridWidth] = useState(480);
  const [itemsStartIndex, setItemsStartIndex] = useState(
    restored?.itemsStartIndex ?? 0,
  );
  const nextPageStartRef = useRef(
    restored?.nextPageStartIndex ??
      (restored?.itemsStartIndex ?? 0) + (restored?.items.length ?? 0),
  );
  const [alphaOffsets, setAlphaOffsets] = useState<AlphaOffsets | null>(null);
  const [alphaLoading, setAlphaLoading] = useState(false);
  const alphaRequestRef = useRef<Promise<AlphaOffsets | null> | null>(null);
  const alphaGenerationRef = useRef(0);
  const [activeLetter, setActiveLetter] = useState<AlphaKey>('#');
  const gridRef = useRef<any>(null);
  const alphaRefs = useRef<Partial<Record<AlphaKey, any>>>({});
  const alphaFocusedRef = useRef(false);
  const focusAfterJumpRef = useRef(false);
  const [searchTerm, setSearchTerm] = useState(restored?.searchTerm ?? '');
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
  /** What is in the search field; applied to the grid after a pause. */
  const [searchDraft, setSearchDraft] = useState(restored?.searchTerm ?? '');
  const [genre, setGenre] = useState<JellyfinGenre | null>(
    restored?.genre ?? null,
  );
  /**
   * The search and genre panels share the Menu panel's slot, so the
   * navigator's Back handling closes them the same way it closes Options.
   */
  const [panel, setPanel] = useState<LibraryPanel>('options');
  /** The toolbar button that opened the last panel, refocused on close. */
  const [toolbarFocus, setToolbarFocus] = useState<'search' | 'genre' | null>(
    null,
  );
  /** null until the genre panel first asks the server. */
  const [genres, setGenres] = useState<JellyfinGenre[] | null>(null);
  const [genresLoading, setGenresLoading] = useState(false);
  const [genresError, setGenresError] = useState(false);
  const [focusedItem, setFocusedItem] = useState<JellyfinMediaItem | null>(
    restored ? restored.items[restored.focusedIndex] ?? null : null,
  );
  const [focusedIndex, setFocusedIndex] = useState(restored?.focusedIndex ?? 0);
  const focusedCardRef = useRef<any>(null);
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
  const focusedItemIdRef = useRef<string | undefined>(undefined);
  const [backdropUrl, setBackdropUrl] = useState<string | null>(null);
  const [displayPreferences, setDisplayPreferenceState] =
    useState<DisplayPreferences>({
      imageSize: 'medium',
      imageType: 'Primary',
    });
  /**
   * The heavy half of an item, keyed by item id, filled in as focus settles.
   * The grid request deliberately does not carry cast, media sources or
   * chapters (see browseItemFields), so the info panel renders what the grid
   * knows first and this fills the rest in a moment later.
   */
  const [itemDetails, setItemDetails] = useState<
    Record<string, JellyfinMediaItem>
  >(restored?.itemDetails ?? {});
  /** Ids already fetched or in flight, so a re-focus does not refetch. */
  const detailRequestsRef = useRef(
    new Set<string>(Object.keys(restored?.itemDetails ?? {})),
  );
  const backdropTimer = React.useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const focusDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);
  focusedItemIdRef.current = focusedItem?.id;

  const queueBackdrop = useCallback((url?: string) => {
    if (!url) {
      return;
    }

    if (backdropTimer.current) {
      clearTimeout(backdropTimer.current);
    }

    backdropTimer.current = setTimeout(() => {
      backdropTimer.current = null;
      if (!mountedRef.current) {
        return;
      }
      setBackdropUrl(url);
    }, 150);
  }, []);

  /**
   * Fetches the full item for `ids` that have not been asked for yet, in the
   * order given, so the focused card is filled before its neighbours. Runs
   * sequentially: a Fire TV walking a grid should not have a dozen requests
   * in flight, and each one is small enough that serialising them still
   * finishes well inside the time it takes to move focus another two rows.
   *
   * A failure is recorded as attempted rather than retried. The panel keeps
   * showing what the grid already gave it, which is the same thing it shows
   * while the request is still running.
   */
  const ensureDetails = useCallback(
    async (ids: string[]) => {
      for (const id of ids) {
        if (!mountedRef.current) {
          return;
        }
        if (detailRequestsRef.current.has(id)) {
          continue;
        }
        detailRequestsRef.current.add(id);

        try {
          const detail = await getItemDetails(
            serverProfile.serverUrl,
            serverProfile.accessToken,
            serverProfile.userId,
            id,
          );

          if (!mountedRef.current) {
            return;
          }

          setItemDetails((current) => {
            const next = {...current, [id]: detail};
            const keys = Object.keys(next);
            if (keys.length > DETAIL_CACHE_LIMIT) {
              for (const stale of keys.slice(
                0,
                keys.length - DETAIL_CACHE_LIMIT,
              )) {
                delete next[stale];
                detailRequestsRef.current.delete(stale);
              }
            }
            return next;
          });
        } catch (error) {
          // Nothing to show the user: the card and the panel's first pass
          // are already on screen and stay correct without this.
        }
      }
    },
    [serverProfile],
  );

  useEffect(() => {
    let mounted = true;

    getDisplayPreferences().then((preferences) => {
      if (mounted) {
        const legacyPreferences = preferences as DisplayPreferences & {
          displayMode?: string;
        };
        if (legacyPreferences.displayMode === 'horizontal') {
          const nextPreferences = {...legacyPreferences};
          delete nextPreferences.displayMode;
          setDisplayPreferenceState(nextPreferences);
          setDisplayPreferences(nextPreferences).catch(() => undefined);
          return;
        }

        setDisplayPreferenceState(preferences);
      }
    });

    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      if (backdropTimer.current) {
        clearTimeout(backdropTimer.current);
        backdropTimer.current = null;
      }
      if (focusDebounceRef.current) {
        clearTimeout(focusDebounceRef.current);
        focusDebounceRef.current = null;
      }
    };
  }, []);

  // The open grid keeps its items, but only the focused card's details: the
  // rest refetch as focus reaches them.
  useEffect(
    () =>
      onMemoryTrim(() => {
        const keepId = focusedItemIdRef.current;
        setItemDetails((current) =>
          keepId && current[keepId] ? {[keepId]: current[keepId]} : {},
        );
        detailRequestsRef.current = new Set(keepId ? [keepId] : []);
      }),
    [],
  );

  useEffect(() => {
    if (!focusedItem && items.length > 0) {
      setFocusedItem(items[0]);
    }
  }, [focusedItem, items]);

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

  useEffect(() => {
    const next = librarySearchTerm(searchDraft);
    if (next === searchTerm) {
      return;
    }
    // Clearing the field shows the whole library at once; only typing waits.
    if (!next) {
      setSearchTerm('');
      return;
    }
    const timeout = setTimeout(() => setSearchTerm(next), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, [searchDraft, searchTerm]);

  const loadGenres = useCallback(async () => {
    setGenresLoading(true);
    setGenresError(false);
    try {
      const result = await getLibraryGenres(
        serverProfile.serverUrl,
        serverProfile.accessToken,
        libraryId ?? '',
        serverProfile.userId,
        browseScope.includeItemTypes,
      );
      if (mountedRef.current) {
        setGenres(result);
      }
    } catch {
      if (mountedRef.current) {
        setGenresError(true);
      }
    } finally {
      if (mountedRef.current) {
        setGenresLoading(false);
      }
    }
  }, [browseScope, libraryId, serverProfile]);

  const openPanel = (next: 'search' | 'genre') => {
    setPanel(next);
    setToolbarFocus(next);
    if (next === 'genre' && genres === null && !genresLoading) {
      loadGenres();
    }
    onMenuVisibleChange(true);
  };

  // Whatever closed the panel -- Back, Close, a pick -- the next one the Menu
  // key opens is Options again.
  //
  // Closing Options unmounts the focused radio and nothing takes focus back:
  // the grid cards only read hasTVPreferredFocus as they mount. Left alone,
  // the next key press lands on the first focusable view, now the Search
  // button, so Right + Enter opened the keyboard. Hand focus back to the card
  // the user was on instead. Search and Genre close onto their own buttons.
  const menuWasVisibleRef = useRef(menuVisible);
  useEffect(() => {
    const wasVisible = menuWasVisibleRef.current;
    menuWasVisibleRef.current = menuVisible;
    if (menuVisible) {
      return;
    }
    setPanel('options');
    if (!wasVisible || toolbarFocus) {
      return;
    }
    const timer = setTimeout(() => {
      focusedCardRef.current?.requestTVFocus?.();
    }, 120);
    return () => clearTimeout(timer);
  }, [menuVisible, toolbarFocus]);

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
            imageType: displayPreferences.imageType,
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
      displayPreferences.imageType,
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
          imageType: displayPreferences.imageType,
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
    displayPreferences.imageType,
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
            imageType: displayPreferences.imageType,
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
      displayPreferences.imageType,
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

  const loadAlphaIndex = useCallback((): Promise<AlphaOffsets | null> => {
    // A-Z positions come from one library's name order; a merged view has
    // none to jump through.
    if (scope) return Promise.resolve(null);
    if (alphaOffsets) return Promise.resolve(alphaOffsets);
    if (alphaRequestRef.current) return alphaRequestRef.current;
    if (totalCount <= 0) return Promise.resolve(null);
    setAlphaLoading(true);
    const alphaGeneration = alphaGenerationRef.current;
    const request = fetchAlphaOffsets(
      async (nameLessThan) =>
        (
          await getItemsPage(
            serverProfile.serverUrl,
            serverProfile.accessToken,
            libraryId ?? '',
            serverProfile.userId,
            {
              ...filterQuery,
              imageType: displayPreferences.imageType,
              ...libraryBrowseScope(libraryType),
              sortBy: 'name',
              sortDescending: false,
              startIndex: 0,
              limit: 1,
              nameLessThan,
            },
          )
        ).totalRecordCount,
      totalCount,
    )
      .then((offsets) => {
        if (
          mountedRef.current &&
          alphaGeneration === alphaGenerationRef.current
        ) {
          setAlphaOffsets(offsets);
          setActiveLetter(
            letterForIndex(offsets, itemsStartIndex + focusedIndex),
          );
          return offsets;
        }
        return null;
      })
      .catch(() => {
        if (
          mountedRef.current &&
          alphaGeneration === alphaGenerationRef.current
        ) {
          setAlphaOffsets(null);
        }
        return null;
      })
      .finally(() => {
        if (alphaRequestRef.current === request) {
          alphaRequestRef.current = null;
        }
        if (
          mountedRef.current &&
          alphaGeneration === alphaGenerationRef.current
        ) {
          setAlphaLoading(false);
        }
      });
    alphaRequestRef.current = request;
    return request;
  }, [
    alphaOffsets,
    scope,
    displayPreferences.imageType,
    filterQuery,
    libraryId,
    libraryType,
    serverProfile,
    totalCount,
    itemsStartIndex,
    focusedIndex,
  ]);

  const jumpToLetter = useCallback(
    (letter: AlphaKey, focusCard = true) => {
      loadAlphaIndex().then((offsets) => {
        if (offsets) jumpToOffset(offsets[letter], letter, focusCard);
      });
    },
    [jumpToOffset, loadAlphaIndex],
  );

  const saveDisplayPreferences = async (
    nextPreferences: DisplayPreferences,
  ) => {
    setDisplayPreferenceState(nextPreferences);
    await setDisplayPreferences(nextPreferences);
  };

  const cardScale = imageSizeScale[displayPreferences.imageSize];
  const gridCardWidth = Math.round((view === 'posters' ? 80 : 140) * cardScale);
  const gridColumns = Math.max(
    1,
    Math.floor((gridWidth + GRID_GAP) / (gridCardWidth + GRID_GAP)),
  );

  /**
   * Clamped so a library that lost items while the user was away still hands
   * focus to a card that exists rather than to none of them.
   */
  const preferredFocusIndex = Math.max(
    Math.min(focusedIndex, items.length - 1),
    0,
  );

  useEffect(() => {
    if (!focusAfterJumpRef.current) return;
    const timer = setTimeout(() => {
      focusedCardRef.current?.requestTVFocus?.();
      focusAfterJumpRef.current = false;
    }, 120);
    return () => clearTimeout(timer);
  }, [items, focusedIndex]);

  const handleCardFocus = (item: JellyfinMediaItem, index: number) => {
    if (focusDebounceRef.current) {
      clearTimeout(focusDebounceRef.current);
    }
    focusDebounceRef.current = setTimeout(() => {
      focusDebounceRef.current = null;
      if (mountedRef.current) {
        setFocusedItem(item);
        // Deliberately on the settle rather than on every focus change: a
        // fast scroll should queue one window of requests, not one per card
        // it passes through.
        ensureDetails(detailPrefetchIds(items, index));
      }
    }, 150);
  };

  // A series has to ask the server for its episode first; a second press
  // while that is in flight would start the player twice.
  const quickPlayPendingRef = useRef(false);

  const quickPlay = (item: JellyfinMediaItem) => {
    if (quickPlayPendingRef.current) {
      return;
    }
    quickPlayPendingRef.current = true;
    resolveQuickPlay(item, serverProfile)
      .then((target) => {
        if (!mountedRef.current) {
          return;
        }
        if (target) {
          onPlayItem?.(target);
        } else {
          onSelectItem?.(item);
        }
      })
      .catch((error) => {
        console.warn('[Astra] Quick play failed, opening the item:', error);
        if (mountedRef.current) {
          onSelectItem?.(item);
        }
      })
      .finally(() => {
        quickPlayPendingRef.current = false;
      });
  };

  useTVEventHandler((event) => {
    if (event.eventKeyAction === 1) {
      return;
    }

    const action = normalizeKeyEvent(event.eventType);
    const alphaEligible = Boolean(
      sortBy === 'name' && !sortDescending && !searchTerm && totalCount > 0,
    );
    const hasAlphaRail = Boolean(alphaEligible && alphaOffsets);
    if (
      !menuVisible &&
      alphaEligible &&
      action === 'right' &&
      focusedIndex % gridColumns === gridColumns - 1
    ) {
      const focusLetter = (offsets: AlphaOffsets | null) => {
        const letter = offsets
          ? letterForIndex(offsets, itemsStartIndex + focusedIndex)
          : '#';
        setActiveLetter(letter);
        setTimeout(() => alphaRefs.current[letter]?.requestTVFocus?.(), 80);
      };
      if (alphaOffsets) focusLetter(alphaOffsets);
      else loadAlphaIndex().then(focusLetter);
      return;
    }
    if (!menuVisible && hasAlphaRail && alphaFocusedRef.current) {
      const currentPosition = ALPHA_KEYS.indexOf(activeLetter);
      if (action === 'left') {
        jumpToLetter(activeLetter, true);
        return;
      }
      if (action === 'up' || action === 'down') {
        const delta = action === 'up' ? -1 : 1;
        const nextLetter =
          ALPHA_KEYS[
            Math.max(
              0,
              Math.min(ALPHA_KEYS.length - 1, currentPosition + delta),
            )
          ];
        setActiveLetter(nextLetter);
        alphaRefs.current[nextLetter]?.requestTVFocus?.();
        jumpToLetter(nextLetter, false);
        return;
      }
    }
    if (
      (action === 'play' || action === 'playPause') &&
      !menuVisible &&
      onPlayItem &&
      !onTransportKey?.()
    ) {
      const item = items[focusedIndex];
      if (item) {
        quickPlay(item);
      }
      return;
    }

    switch (event.eventType) {
      case 'menu':
      case 'context_menu':
        if (!menuVisible) {
          setPanel('options');
          // Options closes back onto the grid, not onto a toolbar button.
          setToolbarFocus(null);
        }
        onMenuVisibleChange(!menuVisible);
        break;
      case 'back':
        if (menuVisible) {
          onMenuVisibleChange(false);
        }
        break;
    }
  });

  return (
    <View style={styles.screen} testID="library-screen">
      <FocusedBackdrop imageUrl={backdropUrl} />
      <View style={styles.contentRow}>
        <View style={styles.leftPane}>
          <View style={styles.header}>
            <Text style={styles.title}>{scope?.title ?? libraryName}</Text>
            <Text style={styles.countText}>
              {items.length
                ? `${itemsStartIndex + focusedIndex + 1} | ${Math.max(
                    totalCount,
                    itemsStartIndex + items.length,
                  )}`
                : '0 | 0'}
            </Text>
          </View>
          <TVFocusGuideView style={styles.toolbar}>
            <FocusableItem
              hasTVPreferredFocus={!menuVisible && toolbarFocus === 'search'}
              onPress={() => openPanel('search')}
              style={[
                styles.toolbarButton,
                searchTerm ? styles.toolbarButtonActive : null,
              ]}
              testID="library-search-button">
              <Text numberOfLines={1} style={styles.toolbarButtonText}>
                {searchTerm
                  ? t('library.searchValue', {term: searchTerm})
                  : t('library.search')}
              </Text>
            </FocusableItem>
            <FocusableItem
              hasTVPreferredFocus={!menuVisible && toolbarFocus === 'genre'}
              onPress={() => openPanel('genre')}
              style={[
                styles.toolbarButton,
                genre ? styles.toolbarButtonActive : null,
              ]}
              testID="library-genre-button">
              <Text numberOfLines={1} style={styles.toolbarButtonText}>
                {genre
                  ? t('library.genreValue', {name: genre.name})
                  : t('library.allGenres')}
              </Text>
            </FocusableItem>
            <FocusableItem
              onPress={() => {
                setPanel('options');
                setToolbarFocus(null);
                onMenuVisibleChange(true);
              }}
              style={styles.toolbarButton}
              testID="library-sort-button">
              <Text numberOfLines={1} style={styles.toolbarButtonText}>
                {t('library.sortBy')}:{' '}
                {sortBy === 'name'
                  ? t('settings.name')
                  : sortOptions().find((option) => option.value === sortBy)
                      ?.label}
              </Text>
            </FocusableItem>
            <FocusableItem
              onPress={() => setSortDescending((value) => !value)}
              style={styles.toolbarButton}
              testID="library-sort-direction">
              <Text style={styles.toolbarButtonText}>
                {sortDescending ? '↓' : '↑'}{' '}
                {t(sortDescending ? 'library.descending' : 'library.ascending')}
              </Text>
            </FocusableItem>
            {!scope &&
            sortBy === 'name' &&
            !sortDescending &&
            !searchTerm &&
            totalCount > 0 ? (
              <FocusableItem
                onPress={() =>
                  loadAlphaIndex().then((offsets) => {
                    if (offsets) {
                      const currentLetter = letterForIndex(
                        offsets,
                        itemsStartIndex + focusedIndex,
                      );
                      setActiveLetter(currentLetter);
                      setTimeout(
                        () =>
                          alphaRefs.current[currentLetter]?.requestTVFocus?.(),
                        80,
                      );
                    }
                  })
                }
                style={styles.toolbarButton}
                testID="library-alpha-button">
                <Text style={styles.toolbarButtonText}>
                  {alphaLoading ? 'A–Z …' : 'A–Z'}
                </Text>
              </FocusableItem>
            ) : null}
            <FocusableItem
              onPress={() =>
                setView((current) =>
                  current === 'posters' ? 'backdrops' : 'posters',
                )
              }
              style={styles.toolbarButton}
              testID="library-view-toggle">
              <Text numberOfLines={1} style={styles.toolbarButtonText}>
                {t('library.view')}:{' '}
                {view === 'posters'
                  ? t('settings.poster')
                  : t('library.backdrops')}
              </Text>
            </FocusableItem>
            <FocusableItem
              onPress={() => setFilterUnwatched((value) => !value)}
              style={[
                styles.toolbarButton,
                filterUnwatched && styles.toolbarButtonActive,
              ]}
              testID="library-filter-unwatched">
              <Text numberOfLines={1} style={styles.toolbarButtonText}>
                {t('library.unwatchedOnly')}
              </Text>
            </FocusableItem>
            <FocusableItem
              onPress={() => setFilterFavorites((value) => !value)}
              style={[
                styles.toolbarButton,
                filterFavorites && styles.toolbarButtonActive,
              ]}
              testID="library-filter-favorites">
              <Text numberOfLines={1} style={styles.toolbarButtonText}>
                {t('library.favoritesOnly')}
              </Text>
            </FocusableItem>
            <FocusableItem
              onPress={() => setFilterFourKHdr((value) => !value)}
              style={[
                styles.toolbarButton,
                filterFourKHdr && styles.toolbarButtonActive,
              ]}
              testID="library-filter-4k-hdr">
              <Text numberOfLines={1} style={styles.toolbarButtonText}>
                {t('library.fourKHdr')}
              </Text>
            </FocusableItem>
          </TVFocusGuideView>
          <LoadingOrError
            emptyText={
              searchTerm || genre ? t('library.noMatches') : t('library.empty')
            }
            errorText={errorText}
            isEmpty={items.length === 0}
            isLoading={isLoading}
            loadingText={t('library.loadingItems')}
            onRetry={() => loadItems()}
            testID="library-status"
          />
          <View style={styles.gridWithRail}>
            <TVFocusGuideView
              onLayout={(event) =>
                setGridWidth(Math.max(1, event.nativeEvent.layout.width))
              }
              style={styles.gridGuide}>
              <FlashList
                ref={gridRef}
                key={`library-grid-${view}-${gridColumns}`}
                contentContainerStyle={styles.grid}
                data={items}
                horizontal={false}
                initialScrollIndex={preferredFocusIndex || undefined}
                keyExtractor={(item) => item.id}
                numColumns={gridColumns}
                onEndReached={() => loadNextPage()}
                onEndReachedThreshold={1}
                renderItem={({index, item}) => {
                  const onFocus = () => {
                    setFocusedIndex(index);
                    if (
                      alphaOffsets &&
                      sortBy === 'name' &&
                      !sortDescending &&
                      view === 'posters'
                    ) {
                      setActiveLetter(
                        letterForIndex(alphaOffsets, itemsStartIndex + index),
                      );
                    }
                    if (index >= items.length - gridColumns * PAGE_AHEAD_ROWS)
                      loadNextPage();
                    handleCardFocus(item, index);
                    queueBackdrop(item.backdropUrl ?? item.imageUrl);
                  };
                  return (
                    <View
                      style={[
                        styles.cardCell,
                        {
                          marginRight:
                            (index + 1) % gridColumns === 0 ? 0 : GRID_GAP,
                        },
                      ]}>
                      <HomeCard
                        id={item.id}
                        shape={view === 'posters' ? 'poster' : 'landscape'}
                        imageScale={cardScale}
                        accent={colors.fill.accent}
                        countPill={
                          item.type === 'Series'
                            ? formatUnplayedBadge(item.unplayedItemCount)
                            : undefined
                        }
                        focusRef={
                          index === focusedIndex ? focusedCardRef : undefined
                        }
                        imageUrl={
                          view === 'posters'
                            ? item.imageUrl
                            : item.backdropUrl ?? item.imageUrl
                        }
                        testID={`media-card-${item.name}`}
                        preferredFocus={index === preferredFocusIndex}
                        onFocus={onFocus}
                        subtitle={
                          item.productionYear
                            ? String(item.productionYear)
                            : channelItemLabel(item) ?? item.type.toLowerCase()
                        }
                        title={item.name}
                        onLongPress={() => onSelectItem?.(item)}
                        onPress={() => onSelectItem?.(item)}
                      />
                    </View>
                  );
                }}
              />
            </TVFocusGuideView>
            {!scope &&
            sortBy === 'name' &&
            !sortDescending &&
            totalCount > 0 &&
            !searchTerm &&
            (alphaOffsets || alphaLoading) ? (
              <ScrollView
                style={styles.alphaRail}
                showsVerticalScrollIndicator={false}>
                {ALPHA_KEYS.map((letter) => (
                  <FocusableItem
                    key={letter}
                    focusRef={(node) => {
                      alphaRefs.current[letter] = node;
                    }}
                    onFocus={() => {
                      alphaFocusedRef.current = true;
                      setActiveLetter(letter);
                    }}
                    onBlur={() => {
                      alphaFocusedRef.current = false;
                    }}
                    onPress={() => jumpToLetter(letter)}
                    style={[
                      styles.alphaKey,
                      activeLetter === letter && styles.alphaKeyActive,
                    ]}
                    testID={`library-alpha-${letter}`}>
                    <Text style={styles.alphaText}>{letter}</Text>
                  </FocusableItem>
                ))}
              </ScrollView>
            ) : null}
          </View>
        </View>
        <View style={styles.rightPane}>
          <AstraStage
            item={
              focusedItem
                ? toStageItem(focusedItem, {
                    spoiler: 'off',
                    badges: true,
                    isNextUp: false,
                  })
                : null
            }
            prefetchUrls={[]}
            variant="strip"
            accent={colors.fill.accent}
            notice={null}
          />
          <LibraryInfoPanel
            accessToken={serverProfile.accessToken}
            item={
              focusedItem ? itemDetails[focusedItem.id] ?? focusedItem : null
            }
            serverUrl={serverProfile.serverUrl}
          />
        </View>
      </View>
      {menuVisible && panel === 'search' ? (
        <Panel
          onClose={() => onMenuVisibleChange(false)}
          title={t('library.searchTitle', {
            name: scope?.title ?? libraryName ?? '',
          })}>
          <TVTextInput
            autoCorrect={false}
            auxOptions={`title:${t('library.searchKeyboardTitle')}`}
            hasTVPreferredFocus={true}
            inputMode="search"
            inputStyle={styles.searchInputText}
            keyboardType="default"
            onChangeText={setSearchDraft}
            onSubmitEditing={() => {
              setSearchTerm(librarySearchTerm(searchDraft));
              onMenuVisibleChange(false);
            }}
            placeholder={t('library.searchPlaceholder')}
            placeholderTextColor={colors.text.faint}
            style={styles.searchInput}
            testID="library-search-input"
            value={searchDraft}
          />
          {searchDraft ? (
            <FocusableItem
              onPress={() => {
                setSearchDraft('');
                setSearchTerm('');
              }}
              style={styles.panelButton}
              testID="library-search-clear">
              <Text style={styles.panelButtonText}>
                {t('library.clearSearch')}
              </Text>
            </FocusableItem>
          ) : null}
        </Panel>
      ) : null}
      {menuVisible && panel === 'genre' ? (
        <Panel
          onClose={() => onMenuVisibleChange(false)}
          title={t('library.genre')}>
          {genresLoading ? (
            <Text style={styles.panelStatus}>{t('library.genresLoading')}</Text>
          ) : genresError ? (
            <>
              <Text style={styles.panelStatus}>
                {t('library.genresFailed')}
              </Text>
              <FocusableItem
                hasTVPreferredFocus={true}
                onPress={() => loadGenres()}
                style={styles.panelButton}
                testID="library-genres-retry">
                <Text style={styles.panelButtonText}>{t('common.retry')}</Text>
              </FocusableItem>
            </>
          ) : (
            <FlatList
              data={[null, ...(genres ?? [])]}
              keyExtractor={(item) => item?.id ?? 'all'}
              ListFooterComponent={
                genres && genres.length === 0 ? (
                  <Text style={styles.panelStatus}>
                    {t('library.noGenres')}
                  </Text>
                ) : null
              }
              renderItem={({item}) => {
                const selected = (item?.id ?? null) === (genre?.id ?? null);
                return (
                  <FocusableItem
                    hasTVPreferredFocus={selected}
                    onPress={() => {
                      setGenre(item);
                      setLibraryFilters((current) => ({
                        ...current,
                        genreIds: item ? [item.id] : [],
                      }));
                      onMenuVisibleChange(false);
                    }}
                    style={[
                      styles.panelButton,
                      selected ? styles.toolbarButtonActive : null,
                    ]}
                    testID={`library-genre-${item?.id ?? 'all'}`}>
                    <Text style={styles.panelButtonText}>
                      {item ? item.name : t('library.allGenres')}
                    </Text>
                  </FocusableItem>
                );
              }}
              style={styles.genreList}
            />
          )}
        </Panel>
      ) : null}
      {menuVisible && panel === 'options' ? (
        <Panel
          onClose={() => onMenuVisibleChange(false)}
          title={t('library.options')}>
          <PreferenceRadioGroup
            options={sortOptions()}
            selectedValue={sortBy}
            title={t('library.sortBy')}
            onSelect={(nextSort) => {
              if (nextSort === sortBy)
                setSortDescending((descending) => !descending);
              else setSortBy(nextSort);
            }}
            preferredFocusValue={sortBy}
          />
          <PreferenceRadioGroup
            options={sortOrderOptions()}
            selectedValue={sortDescending}
            title={t('library.sortOrder')}
            onSelect={setSortDescending}
          />
          <PreferenceRadioGroup
            options={filterOptions()}
            selectedValue={filterUnwatched}
            title={t('library.filter')}
            onSelect={setFilterUnwatched}
          />
          <PreferenceRadioGroup
            options={favoriteOptions()}
            selectedValue={filterFavorites}
            title={t('library.favorites')}
            onSelect={setFilterFavorites}
          />
          <PreferenceRadioGroup
            options={imageSizeOptions()}
            selectedValue={displayPreferences.imageSize}
            title={t('library.displayImageSize')}
            onSelect={(imageSize) =>
              saveDisplayPreferences({...displayPreferences, imageSize})
            }
          />
          <PreferenceRadioGroup
            options={imageTypeOptions()}
            selectedValue={displayPreferences.imageType}
            title={t('library.displayImageType')}
            onSelect={(imageType) =>
              saveDisplayPreferences({...displayPreferences, imageType})
            }
          />
        </Panel>
      ) : null}
    </View>
  );
};

const Panel = ({
  children,
  onClose,
  title,
}: React.PropsWithChildren<{onClose: () => void; title: string}>) => (
  <View style={styles.overlay}>
    <View style={styles.panel}>
      <Text style={styles.panelTitle}>{title}</Text>
      <TVFocusGuideView style={styles.panelActions}>
        {children}
      </TVFocusGuideView>
      <FocusableItem
        onPress={onClose}
        style={styles.panelButton}
        testID="library-panel-close">
        <Text style={styles.panelButtonText}>{t('common.close')}</Text>
      </FocusableItem>
    </View>
  </View>
);

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.surface.screen,
    paddingLeft: 42,
    paddingRight: 32,
    paddingTop: 32,
  },
  contentRow: {
    flex: 1,
    flexDirection: 'row',
  },
  leftPane: {
    flex: 1,
    width: '58%',
  },
  rightPane: {
    width: '42%',
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 15,
  },
  title: {
    color: colors.text.primary,
    fontSize: 29,
    fontWeight: '800',
    flex: 1,
  },
  countText: {
    color: colors.text.secondary,
    fontSize: 11,
    fontWeight: '700',
    minWidth: 48,
    textAlign: 'center',
  },
  status: {
    color: colors.text.secondary,
    fontSize: 15,
  },
  error: {
    color: colors.text.error,
    fontSize: 14,
  },
  retryButton: {
    width: 65,
    height: 25,
    borderRadius: 4,
    backgroundColor: colors.surface.control,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  retryText: {
    color: colors.text.primary,
    fontSize: 10,
    fontWeight: '700',
  },
  gridGuide: {
    flex: 1,
  },
  gridWithRail: {flex: 1, flexDirection: 'row'},
  alphaRail: {width: 24, marginLeft: 3},
  alphaKey: {
    alignItems: 'center',
    borderRadius: 2,
    height: 14,
    justifyContent: 'center',
  },
  alphaKeyActive: {backgroundColor: colors.surface.raised},
  alphaText: {color: colors.text.secondary, fontSize: 8, fontWeight: '700'},
  toolbar: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    gap: 7,
    marginBottom: 11,
  },
  toolbarButton: {
    backgroundColor: colors.surface.control,
    borderColor: 'transparent',
    borderRadius: 4,
    borderWidth: 1,
    justifyContent: 'center',
    maxWidth: 155,
    minHeight: 25,
    paddingHorizontal: 9,
  },
  toolbarButtonActive: {
    borderColor: colors.border.focus,
  },
  toolbarButtonText: {
    color: colors.text.primary,
    fontSize: 10,
    fontWeight: '700',
  },
  searchInput: {
    backgroundColor: colors.surface.card,
    borderColor: colors.border.focus,
    borderRadius: 4,
    borderWidth: 1,
    height: 31,
    marginBottom: 7,
    paddingHorizontal: 9,
  },
  searchInputText: {
    color: colors.text.primary,
    fontSize: 13,
  },
  genreList: {
    maxHeight: 280,
  },
  panelStatus: {
    color: colors.text.secondary,
    fontSize: 11,
    marginBottom: 7,
  },
  grid: {
    paddingBottom: 40,
  },
  cardCell: {marginBottom: GRID_GAP},
  overlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'flex-end',
    backgroundColor: colors.scrim.medium,
    paddingRight: 42,
    paddingTop: 61,
  },
  panel: {
    width: 390,
    borderRadius: 4,
    backgroundColor: colors.surface.sunken,
    borderColor: colors.border.subtle,
    borderWidth: 1,
    padding: 11,
  },
  panelTitle: {
    color: colors.text.primary,
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 8,
  },
  panelActions: {
    gap: 1,
  },
  panelGroupTitle: {
    color: colors.text.muted,
    fontSize: 10,
    fontWeight: '800',
    marginBottom: 4,
    marginTop: 6,
  },
  panelButton: {
    minHeight: 25,
    borderRadius: 4,
    backgroundColor: colors.surface.control,
    justifyContent: 'center',
    marginBottom: 5,
    paddingHorizontal: 7,
  },
  panelButtonText: {
    color: colors.text.primary,
    fontSize: 10,
    fontWeight: '700',
  },
});
