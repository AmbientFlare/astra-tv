/**
 * Pages of a library that arrive faster than the screen redraws (issue #147).
 *
 * The grid can ask for the next page as soon as the last one landed, before
 * React has drawn it. Every title still has to reach the list, and the count
 * has to match the library.
 */
import {act, renderHook} from '@testing-library/react-native';
import {EMPTY_FILTERS} from '../src/screens/LibraryScreen/libraryQuery';
import {useLibraryItems} from '../src/screens/LibraryScreen/useLibraryItems';
import type {JellyfinMediaItem} from '../src/services/jellyfin/types';

const mockGetItemsPage = jest.fn();
jest.mock('../src/services/jellyfin', () => ({
  ...jest.requireActual('../src/services/jellyfin'),
  getItemsPage: (...args: unknown[]) => mockGetItemsPage(...args),
}));

const makeLibrary = (count: number) =>
  Array.from({length: count}, (_, i) => ({
    id: `item-${i}`,
    name: `Sample ${i}`,
    type: 'Movie',
  })) as JellyfinMediaItem[];

const serve = (library: JellyfinMediaItem[]) =>
  mockGetItemsPage.mockImplementation(async (...args: any[]) => {
    const {startIndex = 0, limit = library.length} = args[4] ?? {};
    return {
      items: library.slice(startIndex, startIndex + limit),
      totalRecordCount: library.length,
    };
  });

const ref = <T,>(current: T) => ({current});

const openLibrary = async () => {
  const options = {
    serverProfile: {
      serverUrl: 'https://media.example.com',
      accessToken: 'token',
      userId: 'user-1',
    },
    libraryId: 'library-1',
    libraryType: 'movies',
    libraries: [],
    hiddenLibraryIds: [],
    sessionId: 'paging-test',
    sortBy: 'name',
    sortDescending: false,
    libraryFilters: EMPTY_FILTERS,
    view: 'posters',
    searchTerm: '',
    imageType: 'Primary',
    focusedIndex: 0,
    setFocusedIndex: jest.fn(),
    focusedItem: null,
    setFocusedItem: jest.fn(),
    itemDetails: {},
    ensureDetails: jest.fn(async () => undefined),
    mountedRef: ref(true),
    gridRef: ref({scrollToIndex: jest.fn()}),
    focusedCardRef: ref(null),
    focusAfterJumpRef: ref(false),
    alphaGenerationRef: ref(0),
    alphaRequestRef: ref(null),
    setAlphaOffsets: jest.fn(),
    setActiveLetter: jest.fn(),
  };
  const view = renderHook(() => useLibraryItems(options as never));
  await act(async () => undefined);
  return view.result;
};

const idsOf = (items: JellyfinMediaItem[]) => items.map((item) => item.id);

describe('pages that arrive before the last one is drawn', () => {
  beforeEach(() => mockGetItemsPage.mockReset());

  it('keeps every title and the full count', async () => {
    const library = makeLibrary(316);
    serve(library);
    const result = await openLibrary();
    expect(result.current.items).toHaveLength(100);

    // One act: nothing is redrawn between these pages.
    await act(async () => {
      const {loadNextPage} = result.current;
      await loadNextPage();
      await loadNextPage();
      await loadNextPage();
    });

    expect(idsOf(result.current.items)).toEqual(idsOf(library));
    expect(result.current.totalCount).toBe(316);
  });

  it('keeps the rows above when the next page lands straight after them', async () => {
    const library = makeLibrary(316);
    serve(library);
    const result = await openLibrary();
    await act(async () => {
      await result.current.jumpToOffset(150, undefined, false);
    });
    expect(result.current.itemsStartIndex).toBe(150);

    await act(async () => {
      const {loadPreviousPage, loadNextPage} = result.current;
      await loadPreviousPage(0, 5);
      await loadNextPage();
    });

    expect(result.current.itemsStartIndex).toBe(50);
    expect(idsOf(result.current.items)).toEqual(idsOf(library.slice(50)));
    expect(result.current.totalCount).toBe(316);
  });
});
