import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {PosterMenuLayer} from '../../components/posterActions/PosterMenuLayer';
import {usePosterMenu} from '../../components/posterActions/usePosterMenu';
import type {JellyfinLibrary, JellyfinMediaItem} from '../../services/jellyfin';
import {colors} from '../../theme';
import {AlphaBar, AlphaSpacer} from './AlphaBar';
import {type AlphaKey, type AlphaOffsets} from './alphaIndex';
import {GRID_COLUMNS, menuCardSize} from './libraryCard';
import {LibraryGrid, LibraryStatus} from './LibraryGrid';
import {useCardNodes} from './useCardNodes';
import {useLatestCallbacks} from '../../hooks/useLatestCallbacks';
import {LibraryPanels} from './LibraryPanels';
import {LibraryPills, type LibraryPanelId} from './LibraryPills';
import {activeFilterCount, EMPTY_FILTERS} from './libraryQuery';
import type {LibraryScreenProps} from './libraryScreenProps';
import {libraryPlayOrder} from './playOrder';
import {useAlphaIndex} from './useAlphaIndex';
import {useCardFocus} from './useCardFocus';
import {useFilterValues} from './useFilterValues';
import {useFocusHandoff} from './useFocusHandoff';
import {useLibraryDetails} from './useLibraryDetails';
import {useLibraryItems} from './useLibraryItems';
import {useLibraryKeys} from './useLibraryKeys';
import {useLibraryQueryState} from './useLibraryQueryState';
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
  onReady,
  serverProfile,
}: LibraryScreenProps) => {
  const {
    sessionId,
    restored,
    sortBy,
    setSortBy,
    sortDescending,
    setSortDescending,
    libraryFilters,
    setLibraryFilters,
    view,
    setView,
    applied,
  } = useLibraryQueryState({
    libraryId,
    scope,
    initialSort,
    initialFilters,
    serverProfile,
  });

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
  const cardFocusedRef = useRef(false);
  const pillFocusedRef = useRef(false);
  const pillRefs = useRef<Partial<Record<LibraryPanelId, any>>>({});
  const focusAfterJumpRef = useRef(false);
  const [focusedItem, setFocusedItem] = useState<JellyfinMediaItem | null>(
    restored ? restored.items[restored.focusedIndex] ?? null : null,
  );
  const [focusedIndex, setFocusedIndex] = useState(restored?.focusedIndex ?? 0);
  const cards = useCardNodes(focusedIndex);
  const {focusedCardRef, firstCardRef} = cards;
  const focusedItemIdRef = useRef<string | undefined>(undefined);
  const mountedRef = useRef(true);
  focusedItemIdRef.current = focusedItem?.id;

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
    };
  }, []);

  const {itemDetails, ensureDetails} = useLibraryDetails({
    serverProfile,
    restoredDetails: restored?.itemDetails,
    mountedRef,
    focusedItemIdRef,
  });

  const {
    items,
    totalCount,
    isLoading,
    errorText,
    itemsStartIndex,
    browseScope,
    scopeParents,
    fetchPage,
    cursorsRef,
    nextPageStartRef,
    filterQuery,
    loadItems,
    loadNextPage,
    loadPreviousPage,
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

  // The films after a picked one, as the page shows them now: read at press
  // time, from what is loaded and where the grid has read to.
  const playOrderFor = (item: JellyfinMediaItem) =>
    libraryPlayOrder({
      items,
      index: items.findIndex(({id}) => id === item.id),
      sort: applied.sortBy,
      fetchPage,
      query: {
        ...filterQuery,
        imageType: 'Primary',
        searchTerm,
        sortBy: applied.sortBy,
        sortDescending: applied.sortDescending,
      },
      cursors: cursorsRef.current,
      nextStart: nextPageStartRef.current,
      totalCount,
    });

  const posterMenu = usePosterMenu({
    serverProfile,
    play: (item, options) =>
      onPlayItem?.(item, {...options, playOrder: playOrderFor(item)}),
    // Details keeps the order too, as a press on the poster does.
    openItem: (item) => onSelectItem?.(item, playOrderFor(item)),
    focusCard: () => focusedCardRef.current?.requestTVFocus?.(),
  });
  const {patchItems} = posterMenu;
  // The same list each draw unless it changed, so the grid is not drawn again.
  const shown = useMemo(() => patchItems(items), [patchItems, items]);
  // Handlers that keep their identity, for the same reason.
  const gridHandlers = useLatestCallbacks({
    onFocusCard: (item: JellyfinMediaItem, index: number) => {
      cardFocusedRef.current = true;
      onFocusCard(item, index);
    },
    onBlurCard: () => {
      cardFocusedRef.current = false;
    },
    onPressCard: (item: JellyfinMediaItem) =>
      onSelectItem?.(item, playOrderFor(item)),
    onMenuCard: (item: JellyfinMediaItem) =>
      posterMenu.openMenu(
        'grid',
        posterMenu.patch(itemDetails[item.id] ?? item),
        focusedCardRef.current,
      ),
    onEndReached: () => loadNextPage(),
  });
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
  // The same for the A–Z bar: the jump changes with every focus move.
  const alphaHandlers = useLatestCallbacks({
    onPress: (letter: AlphaKey) => jumpToLetter(letter),
  });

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
    mountedRef,
  });

  useLibraryKeys({
    serverProfile,
    // A pop-up over the grid owns the keys the same way a panel does.
    menuVisible: menuVisible || Boolean(openPoster || picker),
    onSelectItem,
    // Quick play keeps the order, as the poster menu's Play does.
    onPlayItem: onPlayItem
      ? (target) => onPlayItem(target, {playOrder: playOrderFor(target)})
      : undefined,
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
    cardFocusedRef,
    pillFocusedRef,
    pillRefs,
    focusedCardRef,
    firstCardRef,
    loadPreviousPage: (column, gridColumns) =>
      loadPreviousPage(column, gridColumns, () => cardFocusedRef.current),
    loadAlphaIndex,
    jumpToLetter,
    mountedRef,
  });

  // Effects run after the commit, so the first page (or its error) is
  // already on screen when this reports.
  const readyReported = useRef(false);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  useEffect(() => {
    if (!isLoading && !readyReported.current) {
      readyReported.current = true;
      onReadyRef.current?.();
    }
  }, [isLoading]);

  const narrowed =
    Boolean(searchTerm) || activeFilterCount(applied.filters) > 0;
  const total = Math.max(totalCount, itemsStartIndex + items.length);

  return (
    <View style={[styles.screen, styles.opaque]} testID="library-screen">
      <LibraryPills
        searchActive={Boolean(searchTerm)}
        filterCount={activeFilterCount(libraryFilters)}
        sort={sortBy}
        ascending={!sortDescending}
        pillRefs={pillRefs}
        focusedRef={pillFocusedRef}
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
          gridRef={gridRef}
          cards={cards}
          onFocusCard={gridHandlers.onFocusCard}
          onBlurCard={gridHandlers.onBlurCard}
          claimFocus={
            !menuVisible &&
            !openPoster &&
            !picker &&
            !alphaFocusedRef.current &&
            !pillFocusedRef.current
          }
          onPressCard={gridHandlers.onPressCard}
          onMenuCard={gridHandlers.onMenuCard}
          onEndReached={gridHandlers.onEndReached}
        />
        {alphaVisible ? (
          <AlphaBar
            activeLetter={activeLetter}
            keyRefs={alphaRefs}
            focusedRef={alphaFocusedRef}
            onFocusLetter={setActiveLetter}
            onPress={alphaHandlers.onPress}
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
