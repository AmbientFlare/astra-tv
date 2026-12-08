import React, {useCallback, useEffect, useRef, useState} from 'react';
import {FlatList, ScrollView, StyleSheet, Text, View} from 'react-native';
import {FlashList} from '@shopify/flash-list';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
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
  getLibraryGenres,
  JellyfinGenre,
  JellyfinLibrary,
  JellyfinMediaItem,
  JellyfinSortBy,
} from '../../services/jellyfin';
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
  letterForIndex,
  type AlphaKey,
  type AlphaOffsets,
} from './alphaIndex';
import {
  initialLibraryState,
  sameEntryState,
  sessionKey,
  type LibraryFilters,
  type LibraryInitialSort,
  type LibraryScope,
  type LibraryView,
} from './libraryQuery';
import {detailPrefetchIds, librarySessions} from './librarySessions';
import {useAlphaIndex} from './useAlphaIndex';
import {useLibraryDetails} from './useLibraryDetails';
import {useLibraryItems} from './useLibraryItems';
import {useLibraryKeys, type LibraryPanel} from './useLibraryKeys';

// What tests and the navigator import from here stays importable from here.
export {
  detailPrefetchIds,
  LIBRARY_RESTORE_LIMIT,
  resetLibrarySessions,
} from './librarySessions';
export {libraryBrowseScope} from './useLibraryItems';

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
  const [alphaOffsets, setAlphaOffsets] = useState<AlphaOffsets | null>(null);
  const alphaRequestRef = useRef<Promise<AlphaOffsets | null> | null>(null);
  const alphaGenerationRef = useRef(0);
  const [activeLetter, setActiveLetter] = useState<AlphaKey>('#');
  const gridRef = useRef<any>(null);
  const alphaRefs = useRef<Partial<Record<AlphaKey, any>>>({});
  const alphaFocusedRef = useRef(false);
  const focusAfterJumpRef = useRef(false);
  const [searchTerm, setSearchTerm] = useState(restored?.searchTerm ?? '');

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
  const focusedItemIdRef = useRef<string | undefined>(undefined);
  const [displayPreferences, setDisplayPreferenceState] =
    useState<DisplayPreferences>({
      imageSize: 'medium',
      imageType: 'Primary',
    });
  const backdropTimer = React.useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const focusDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);
  focusedItemIdRef.current = focusedItem?.id;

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

  const {itemDetails, ensureDetails, backdropUrl, queueBackdrop} =
    useLibraryDetails({
      serverProfile,
      restoredDetails: restored?.itemDetails,
      mountedRef,
      focusedItemIdRef,
      backdropTimer,
    });

  const {
    items,
    totalCount,
    isLoading,
    errorText,
    itemsStartIndex,
    browseScope,
    filterQuery,
    loadItems,
    loadNextPage,
    jumpToOffset,
  } = useLibraryItems({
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
    imageType: displayPreferences.imageType,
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
  });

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

  const {alphaLoading, loadAlphaIndex, jumpToLetter} = useAlphaIndex({
    serverProfile,
    libraryId,
    libraryType,
    scope,
    imageType: displayPreferences.imageType,
    filterQuery,
    totalCount,
    itemsStartIndex,
    focusedIndex,
    jumpToOffset,
    mountedRef,
    alphaOffsets,
    setAlphaOffsets,
    alphaRequestRef,
    alphaGenerationRef,
    setActiveLetter,
  });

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

  useLibraryKeys({
    serverProfile,
    menuVisible,
    onMenuVisibleChange,
    onSelectItem,
    onPlayItem,
    onTransportKey,
    items,
    sortBy,
    sortDescending,
    searchTerm,
    totalCount,
    itemsStartIndex,
    focusedIndex,
    gridColumns,
    alphaOffsets,
    activeLetter,
    setActiveLetter,
    alphaRefs,
    alphaFocusedRef,
    loadAlphaIndex,
    jumpToLetter,
    setPanel,
    setToolbarFocus,
    mountedRef,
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
