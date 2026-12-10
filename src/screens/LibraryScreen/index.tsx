import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {FocusedBackdrop} from '../../components/FocusedBackdrop';
import {useShellBackdrop} from '../../navigation/AppShell';
import {PosterMenuLayer} from '../../components/posterActions/PosterMenuLayer';
import {usePosterMenu} from '../../components/posterActions/usePosterMenu';
import type {JellyfinLibrary, JellyfinMediaItem} from '../../services/jellyfin';
import {colors} from '../../theme';
import {AlphaBar, AlphaSpacer} from './AlphaBar';
import {type AlphaKey, type AlphaOffsets} from './alphaIndex';
import {GRID_COLUMNS, menuCardSize} from './libraryCard';
import {LibraryGrid, LibraryStatus} from './LibraryGrid';
import {LibraryPanels} from './LibraryPanels';
import {LibraryPills, type LibraryPanelId} from './LibraryPills';
import {
  activeFilterCount,
  EMPTY_FILTERS,
  initialLibraryState,
  sameEntryState,
  sessionKey,
  type LibraryFilters,
  type LibrarySort,
  type LibraryView,
} from './libraryQuery';
import type {LibraryScreenProps} from './libraryScreenProps';
import {librarySessions} from './librarySessions';
import {useAlphaIndex} from './useAlphaIndex';
import {useCardFocus} from './useCardFocus';
import {useDebouncedValue} from './useDebouncedValue';
import {useFilterValues} from './useFilterValues';
import {useFocusHandoff} from './useFocusHandoff';
import {useLibraryDetails} from './useLibraryDetails';
import {useLibraryItems} from './useLibraryItems';
import {useLibraryKeys} from './useLibraryKeys';
import {useLibrarySearch} from './useLibrarySearch';
import {useLibraryShuffle} from './useLibraryShuffle';
import {LoadingOrError} from '../../components/LoadingOrError';

// What tests and the navigator import from here stays importable from here.
export {LIBRARY_SEARCH_MIN_LENGTH, librarySearchTerm} from './useLibrarySearch';
export {
  detailPrefetchIds,
  LIBRARY_RESTORE_LIMIT,
  resetLibrarySessions,
} from './librarySessions';
export {libraryBrowseScope} from './libraryScope';

/** Pause after the last sort or filter change before the grid reloads. */
const QUERY_DEBOUNCE_MS = 300;

const NO_IDS: string[] = [];
const NO_LIBRARIES: JellyfinLibrary[] = [];

export const LibraryScreen = ({
  libraryId,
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

  // What the panels show, as it is changed. The grid follows once the changes
  // stop: see `applied`.
  const [sortBy, setSortBy] = useState<LibrarySort>(entry.state.sortBy);
  const [sortDescending, setSortDescending] = useState(
    entry.state.sortDescending,
  );
  const [libraryFilters, setLibraryFilters] = useState<LibraryFilters>(
    entry.state.filters,
  );
  const [view, setView] = useState<LibraryView>(restored?.view ?? 'posters');
  const query = useMemo(
    () => ({sortBy, sortDescending, filters: libraryFilters}),
    [sortBy, sortDescending, libraryFilters],
  );
  const applied = useDebouncedValue(query, QUERY_DEBOUNCE_MS);

  const search = useLibrarySearch(restored?.searchTerm ?? '');
  const searchTerm = search.term;
  const [panel, setPanel] = useState<LibraryPanelId>('filter');
  const [alphaOffsets, setAlphaOffsets] = useState<AlphaOffsets | null>(null);
  const alphaRequestRef = useRef<Promise<AlphaOffsets | null> | null>(null);
  const alphaGenerationRef = useRef(0);
  const [activeLetter, setActiveLetter] = useState<AlphaKey>('#');
  const gridRef = useRef<any>(null);
  const alphaRefs = useRef<Partial<Record<AlphaKey, any>>>({});
  const alphaFocusedRef = useRef(false);
  const pillRefs = useRef<Partial<Record<LibraryPanelId, any>>>({});
  const focusAfterJumpRef = useRef(false);
  const [focusedItem, setFocusedItem] = useState<JellyfinMediaItem | null>(
    restored ? restored.items[restored.focusedIndex] ?? null : null,
  );
  const [focusedIndex, setFocusedIndex] = useState(restored?.focusedIndex ?? 0);
  const focusedCardRef = useRef<any>(null);
  const firstCardRef = useRef<any>(null);
  const focusedItemIdRef = useRef<string | undefined>(undefined);
  const backdropTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);
  focusedItemIdRef.current = focusedItem?.id;

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      if (backdropTimer.current) {
        clearTimeout(backdropTimer.current);
        backdropTimer.current = null;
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
    scopeParents,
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
    sortBy: applied.sortBy,
    sortDescending: applied.sortDescending,
    libraryFilters: applied.filters,
    view,
    searchTerm,
    imageType: 'Primary',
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

  const filterValues = useFilterValues({
    serverProfile,
    libraryId,
    parentIds: scopeParents,
    includeItemTypes: browseScope.includeItemTypes,
    wanted: menuVisible && panel === 'filter',
    mountedRef,
  });

  const openPanel = (next: LibraryPanelId) => {
    setPanel(next);
    onMenuVisibleChange(true);
  };
  const closePanel = useCallback(
    () => onMenuVisibleChange(false),
    [onMenuVisibleChange],
  );

  // The bar lists names in order: with another sort, a search, or a merged
  // view there is nothing for its letters to point at.
  const alphaVisible = Boolean(
    !scope && applied.sortBy === 'name' && !searchTerm && totalCount > 0,
  );
  const {loadAlphaIndex, jumpToLetter} = useAlphaIndex({
    serverProfile,
    libraryId,
    libraryType,
    scope,
    imageType: 'Primary',
    sortDescending: applied.sortDescending,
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

  useFocusHandoff({
    menuVisible,
    panel,
    alphaVisible,
    items,
    focusedIndex,
    pillRefs,
    alphaFocusedRef,
    firstCardRef,
    focusedCardRef,
    focusAfterJumpRef,
  });

  const posterMenu = usePosterMenu({
    serverProfile,
    play: (item, options) => onPlayItem?.(item, options),
    openItem: (item) => onSelectItem?.(item),
    focusCard: () => focusedCardRef.current?.requestTVFocus?.(),
  });
  const shown = posterMenu.patchItems(items);
  const shuffle = useLibraryShuffle({
    serverProfile,
    libraryId,
    libraryType,
    scope,
    scopeParents,
    filterQuery,
    onPlayItem,
    mountedRef,
    hasTitles: !isLoading && !errorText && items.length > 0,
  });
  const {menu: openPoster, picker} = posterMenu.layer;

  const columns = GRID_COLUMNS[view];
  const onFocusCard = useCardFocus({
    items,
    itemsStartIndex,
    columns,
    alphaVisible,
    alphaOffsets,
    sortDescending: applied.sortDescending,
    setFocusedIndex,
    setFocusedItem,
    setActiveLetter,
    loadNextPage,
    ensureDetails,
    queueBackdrop,
    mountedRef,
  });

  useLibraryKeys({
    serverProfile,
    // A pop-up over the grid owns the keys the same way a panel does.
    menuVisible: menuVisible || Boolean(openPoster || picker),
    onMenuVisibleChange,
    onSelectItem,
    onPlayItem,
    onTransportKey,
    items,
    sortDescending: applied.sortDescending,
    alphaVisible,
    itemsStartIndex,
    focusedIndex,
    gridColumns: columns,
    alphaOffsets,
    activeLetter,
    setActiveLetter,
    alphaRefs,
    alphaFocusedRef,
    loadAlphaIndex,
    jumpToLetter,
    mountedRef,
  });

  // Beside the rail the shell draws the picture across the whole screen;
  // drawn here it would stop at the page's edge, short of the rail.
  const shellBackdrop = useShellBackdrop(backdropUrl);

  const narrowed =
    Boolean(searchTerm) || activeFilterCount(applied.filters) > 0;
  const total = Math.max(totalCount, itemsStartIndex + items.length);

  return (
    <View
      style={[styles.screen, !shellBackdrop && styles.opaque]}
      testID="library-screen">
      {shellBackdrop ? null : (
        <FocusedBackdrop imageUrl={backdropUrl} blurRadius={12} darken />
      )}
      <LibraryPills
        searchActive={Boolean(searchTerm)}
        filterCount={activeFilterCount(libraryFilters)}
        sort={sortBy}
        ascending={!sortDescending}
        pillRefs={pillRefs}
        onOpen={openPanel}
        onShuffle={shuffle.onShuffle}
      />
      <LoadingOrError errorText={shuffle.errorText} testID="library-shuffle" />
      <LibraryStatus
        isLoading={isLoading}
        errorText={errorText}
        isEmpty={items.length === 0}
        narrowed={narrowed}
        onRetry={() => loadItems()}
        onClearAll={() => {
          setLibraryFilters(EMPTY_FILTERS);
          search.clear();
        }}
      />
      <View style={styles.body}>
        <LibraryGrid
          items={shown}
          view={view}
          focusedIndex={focusedIndex}
          gridRef={gridRef}
          focusedCardRef={focusedCardRef}
          firstCardRef={firstCardRef}
          onFocusCard={onFocusCard}
          onPressCard={(item) => onSelectItem?.(item)}
          onMenuCard={(item) =>
            posterMenu.openMenu(
              'grid',
              posterMenu.patch(itemDetails[item.id] ?? item),
              focusedCardRef.current,
            )
          }
          onEndReached={() => loadNextPage()}
        />
        {alphaVisible ? (
          <AlphaBar
            activeLetter={activeLetter}
            keyRefs={alphaRefs}
            focusedRef={alphaFocusedRef}
            onFocusLetter={setActiveLetter}
            onPress={jumpToLetter}
          />
        ) : (
          <AlphaSpacer />
        )}
      </View>
      {items.length ? (
        <Text style={styles.count} testID="library-count">
          {`${itemsStartIndex + focusedIndex + 1} / ${total}`}
        </Text>
      ) : null}
      <LibraryPanels
        open={menuVisible ? panel : null}
        onClose={closePanel}
        search={search}
        filters={libraryFilters}
        filterValues={filterValues}
        onFiltersChange={setLibraryFilters}
        sort={sortBy}
        ascending={!sortDescending}
        view={view}
        onSortChange={(next) => {
          setSortBy(next.sort);
          setSortDescending(!next.ascending);
          setView(next.view);
        }}
      />
      <PosterMenuLayer
        accent={colors.fill.accent}
        shape={view === 'posters' ? 'poster' : 'landscape'}
        size={menuCardSize(view, openPoster?.anchor.width ?? 0)}
        {...posterMenu.layer}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    paddingLeft: 42,
    paddingRight: 20,
    paddingTop: 16,
  },
  opaque: {backgroundColor: colors.surface.screen},
  body: {flex: 1, flexDirection: 'row', marginTop: 8},
  count: {
    bottom: 6,
    color: colors.text.secondary,
    fontSize: 11,
    fontWeight: '700',
    left: 0,
    position: 'absolute',
    right: 0,
    textAlign: 'center',
  },
});
