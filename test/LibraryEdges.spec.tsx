import React from 'react';
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
} from '@testing-library/react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {AlphaBar} from '../src/screens/LibraryScreen/AlphaBar';
import {LibraryGrid} from '../src/screens/LibraryScreen/LibraryGrid';
import {LibraryPills} from '../src/screens/LibraryScreen/LibraryPills';
import {SortPanel} from '../src/screens/LibraryScreen/SortPanel';
import {useLibraryKeys} from '../src/screens/LibraryScreen/useLibraryKeys';
import {useLibraryPrevious} from '../src/screens/LibraryScreen/useLibraryPrevious';
import type {JellyfinMediaItem} from '../src/services/jellyfin/types';

const mockTvHandlers: Array<(event: Record<string, unknown>) => void> = [];
jest.mock('@amazon-devices/react-native-kepler', () => {
  const actual = jest.requireActual('@amazon-devices/react-native-kepler');
  return {
    ...actual,
    useTVEventHandler: (handler: (event: Record<string, unknown>) => void) => {
      mockTvHandlers.push(handler);
    },
  };
});

const mockGetItemsPage = jest.fn();
jest.mock('../src/services/jellyfin', () => ({
  ...jest.requireActual('../src/services/jellyfin'),
  getItemsPage: (...args: unknown[]) => mockGetItemsPage(...args),
}));

const makeItems = (from: number, count: number): JellyfinMediaItem[] =>
  Array.from({length: count}, (_, i) => ({
    id: `item-${from + i}`,
    name: `Sample ${from + i}`,
    type: 'Movie',
  })) as JellyfinMediaItem[];

const press = (eventType: string) =>
  act(() => {
    mockTvHandlers[mockTvHandlers.length - 1]({eventType, eventKeyAction: 0});
  });

const guideOf = (testID: string) => {
  let node: any = screen.getByTestId(testID);
  while (node && node.type !== TVFocusGuideView) node = node.parent;
  return node;
};

describe('library keys at the edges of the grid', () => {
  const COLUMNS = 6;
  const setup = (over: Record<string, unknown> = {}) => {
    const pill = {requestTVFocus: jest.fn()};
    const card = {requestTVFocus: jest.fn()};
    const letterKey = {requestTVFocus: jest.fn()};
    const props = {
      serverProfile: {} as never,
      menuVisible: false,
      onMenuVisibleChange: jest.fn(),
      items: makeItems(0, 24),
      sortDescending: false,
      alphaVisible: true,
      itemsStartIndex: 0,
      focusedIndex: 0,
      gridColumns: COLUMNS,
      alphaOffsets: {A: 0} as never,
      activeLetter: 'A' as never,
      setActiveLetter: jest.fn(),
      alphaRefs: {current: {A: letterKey, '#': letterKey}} as never,
      alphaFocusedRef: {current: false},
      cardFocusedRef: {current: true},
      pillFocusedRef: {current: false},
      pillRefs: {current: {search: pill}} as never,
      focusedCardRef: {current: card},
      firstCardRef: {current: card},
      loadPreviousPage: jest.fn(),
      loadAlphaIndex: jest.fn(() => Promise.resolve(null)),
      jumpToLetter: jest.fn(),
      mountedRef: {current: true},
      ...over,
    };
    const rows = {
      step: jest.fn(),
      here: jest.fn(() => props.focusedIndex as number),
      noteFocus: jest.fn(),
    };
    renderHook(() => useLibraryKeys({rows, ...props} as never));
    return {props, pill, card, letterKey, rows};
  };

  beforeEach(() => {
    jest.useFakeTimers();
    mockTvHandlers.length = 0;
  });
  afterEach(() => jest.useRealTimers());

  it('leaves RIGHT alone while a pill holds focus, so Filter can move on to Sort', () => {
    const {props, letterKey} = setup({
      focusedIndex: COLUMNS - 1,
      cardFocusedRef: {current: false},
      pillFocusedRef: {current: true},
    });
    press('right');
    jest.advanceTimersByTime(500);
    expect(props.setActiveLetter).not.toHaveBeenCalled();
    expect(letterKey.requestTVFocus).not.toHaveBeenCalled();
  });

  it('still takes RIGHT from the last column of posters to the A–Z bar', () => {
    const {props} = setup({focusedIndex: COLUMNS - 1});
    press('right');
    expect(props.setActiveLetter).toHaveBeenCalled();
  });

  it('sends UP from anywhere on the top row to the pills', () => {
    const {pill, props} = setup({focusedIndex: 4});
    press('up');
    jest.advanceTimersByTime(200);
    expect(pill.requestTVFocus).toHaveBeenCalled();
    expect(props.loadPreviousPage).not.toHaveBeenCalled();
    expect(props.jumpToLetter).not.toHaveBeenCalled();
  });

  it('brings in the rows above when the grid starts partway into the library', () => {
    const {pill, props} = setup({focusedIndex: 2, itemsStartIndex: 120});
    press('up');
    expect(props.loadPreviousPage).toHaveBeenCalledWith(2, COLUMNS);
    expect(pill.requestTVFocus).not.toHaveBeenCalled();
  });

  it('leaves UP below the top row to the grid', () => {
    const {pill, props} = setup({focusedIndex: COLUMNS + 1});
    press('up');
    jest.advanceTimersByTime(200);
    expect(pill.requestTVFocus).not.toHaveBeenCalled();
    expect(props.loadPreviousPage).not.toHaveBeenCalled();
  });

  it('hands UP and DOWN between rows to the pacer, not the TV', () => {
    const {rows} = setup({focusedIndex: COLUMNS + 1});
    press('down');
    press('up');
    expect(rows.step.mock.calls).toEqual([[1], [-1]]);
  });

  it('goes by the row the pacer has moved to, before the screen hears of it', () => {
    const {pill, rows} = setup({focusedIndex: COLUMNS + 1});
    rows.here.mockReturnValue(2);
    press('up');
    jest.advanceTimersByTime(200);
    expect(pill.requestTVFocus).toHaveBeenCalled();
    expect(rows.step).not.toHaveBeenCalled();
  });

  it('takes DOWN from the pills back to the poster it came from', () => {
    const {card} = setup({
      cardFocusedRef: {current: false},
      pillFocusedRef: {current: true},
    });
    press('down');
    jest.advanceTimersByTime(200);
    expect(card.requestTVFocus).toHaveBeenCalled();
  });

  it('keeps UP and DOWN off the grid while a panel is open', () => {
    const {pill, card, props, rows} = setup({
      menuVisible: true,
      focusedIndex: 1,
      pillFocusedRef: {current: true},
    });
    press('up');
    press('down');
    jest.advanceTimersByTime(200);
    expect(pill.requestTVFocus).not.toHaveBeenCalled();
    expect(card.requestTVFocus).not.toHaveBeenCalled();
    expect(props.loadPreviousPage).not.toHaveBeenCalled();
    expect(rows.step).not.toHaveBeenCalled();
  });
});

describe('Back with a panel open', () => {
  beforeEach(() => {
    mockTvHandlers.length = 0;
  });

  it('leaves Back to the panel, so the same press cannot close it and then leave the library', () => {
    const onMenuVisibleChange = jest.fn();
    renderHook(() =>
      useLibraryKeys({
        serverProfile: {} as never,
        menuVisible: true,
        onMenuVisibleChange,
        items: makeItems(0, 6),
        sortDescending: false,
        alphaVisible: false,
        itemsStartIndex: 0,
        focusedIndex: 0,
        gridColumns: 6,
        alphaOffsets: {} as never,
        activeLetter: 'A' as never,
        setActiveLetter: jest.fn(),
        alphaRefs: {current: {}} as never,
        alphaFocusedRef: {current: false},
        cardFocusedRef: {current: false},
        pillFocusedRef: {current: false},
        pillRefs: {current: {}} as never,
        focusedCardRef: {current: null},
        firstCardRef: {current: null},
        loadPreviousPage: jest.fn(),
        loadAlphaIndex: jest.fn(() => Promise.resolve(null)),
        jumpToLetter: jest.fn(),
        mountedRef: {current: true},
      } as never),
    );
    press('back');
    expect(onMenuVisibleChange).not.toHaveBeenCalled();
  });
});

describe('the Sort panel', () => {
  it('scrolls, so every choice can be reached on the TV', () => {
    render(
      <SortPanel
        sort="name"
        ascending
        view="posters"
        onChange={() => {}}
        onClose={() => {}}
      />,
    );
    const {ScrollView} = jest.requireActual('react-native');
    const scroll = screen.UNSAFE_getByType(ScrollView);
    for (const id of ['sort-name', 'sort-descending', 'view-backdrops']) {
      let node: any = screen.getByTestId(id);
      while (node && node !== scroll) node = node.parent;
      expect(node).toBe(scroll);
    }
  });
});

describe('where the TV may move focus on its own', () => {
  const gridProps = {
    items: makeItems(0, 3),
    view: 'posters' as const,
    gridRef: {current: null},
    cards: {
      refFor: () => () => undefined,
      focusedIndexRef: {current: 0},
      focusedCardRef: {current: null},
      firstCardRef: {current: null},
      nodeAt: () => null,
    },
    onFocusCard: () => {},
    onPressCard: () => {},
    onMenuCard: () => {},
    onEndReached: () => {},
  };

  it('keeps UP on the top row inside the grid, for the keys to decide', () => {
    render(<LibraryGrid {...gridProps} />);
    expect(
      screen.UNSAFE_getAllByType(TVFocusGuideView)[0].props.trapFocusUp,
    ).toBe(true);
  });

  it('keeps every poster from moving UP or DOWN on its own, for the keys to pace', () => {
    render(<LibraryGrid {...gridProps} />);
    const cells = screen.UNSAFE_getAllByType(TVFocusGuideView).slice(1);
    expect(cells).toHaveLength(3);
    for (const cell of cells) {
      expect(cell.props.trapFocusUp).toBe(true);
      expect(cell.props.trapFocusDown).toBe(true);
    }
  });

  it('keeps DOWN and RIGHT on the pills from falling onto the A–Z bar', () => {
    render(
      <LibraryPills
        searchActive={false}
        filterCount={0}
        sort="name"
        ascending
        pillRefs={{current: {}}}
        onOpen={() => {}}
      />,
    );
    const guide = guideOf('library-sort-button');
    expect(guide.props.trapFocusDown).toBe(true);
    expect(guide.props.trapFocusRight).toBe(true);
  });

  it('keeps UP and DOWN on the A–Z bar inside the bar', () => {
    render(
      <AlphaBar
        activeLetter="A"
        keyRefs={{current: {}}}
        focusedRef={{current: false}}
        onFocusLetter={() => {}}
        onPress={() => {}}
      />,
    );
    const guide = guideOf('library-alpha-A');
    expect(guide.props.trapFocusUp).toBe(true);
    expect(guide.props.trapFocusDown).toBe(true);
  });

  it('marks a pill as holding focus while it does', () => {
    const focusedRef = {current: false};
    render(
      <LibraryPills
        searchActive={false}
        filterCount={0}
        sort="name"
        ascending
        pillRefs={{current: {}}}
        focusedRef={focusedRef}
        onOpen={() => {}}
      />,
    );
    fireEvent(screen.getByTestId('library-filter-button'), 'focus');
    expect(focusedRef.current).toBe(true);
    fireEvent(screen.getByTestId('library-filter-button'), 'blur');
    expect(focusedRef.current).toBe(false);
  });

  it('does not let a new list take focus from an open panel or the A–Z bar', () => {
    render(<LibraryGrid {...gridProps} claimFocus={false} />);
    const cards = screen.UNSAFE_queryAllByProps({preferredFocus: true});
    expect(cards).toHaveLength(0);
  });

  it('lets a new list take focus when nothing else holds it', () => {
    render(<LibraryGrid {...gridProps} />);
    expect(
      screen.UNSAFE_getAllByProps({preferredFocus: true}).length,
    ).toBeGreaterThan(0);
  });
});

describe('the rows above a jump', () => {
  const COLUMNS = 6;
  const setup = (itemsStartIndex: number, items: JellyfinMediaItem[]) => {
    const scrollToIndex = jest.fn();
    const requestTVFocus = jest.fn();
    const state = {items, start: itemsStartIndex};
    const props = {
      serverProfile: {
        serverUrl: 'http://server.invalid',
        accessToken: 'token',
        userId: 'user',
      } as never,
      libraryId: 'lib',
      libraryType: undefined,
      filterQuery: {} as never,
      imageType: 'Primary' as const,
      searchTerm: '',
      sortBy: 'SortName' as never,
      sortDescending: false,
      itemsStartIndex,
      itemsRef: {current: items},
      loadGenerationRef: {current: 0},
      pageInFlightRef: {current: false},
      setItems: jest.fn((next: any) => {
        state.items = typeof next === 'function' ? next(state.items) : next;
      }),
      setItemsStartIndex: jest.fn((start: number) => {
        state.start = start;
      }),
      setFocusedIndex: jest.fn(),
      setFocusedItem: jest.fn(),
      ensureDetails: jest.fn(() => Promise.resolve()),
      mountedRef: {current: true},
      gridRef: {current: {scrollToIndex}},
      focusedCardRef: {current: {requestTVFocus}},
      stillWanted: () => true,
    };
    const hook = renderHook(() => useLibraryPrevious(props as never));
    return {hook, props, state, scrollToIndex, requestTVFocus};
  };

  beforeEach(() => {
    jest.useFakeTimers();
    mockGetItemsPage.mockReset();
  });
  afterEach(() => jest.useRealTimers());

  it('puts the rows before the first one loaded above it, and focus on the poster straight up', async () => {
    mockGetItemsPage.mockResolvedValue({
      items: makeItems(24, 96),
      totalRecordCount: 500,
    });
    const {hook, props, state, scrollToIndex} = setup(120, makeItems(120, 30));

    await act(async () => {
      await hook.result.current(2, COLUMNS);
    });

    const query = mockGetItemsPage.mock.calls[0][4];
    // Whole rows only, so every poster keeps its column: 16 rows of 6.
    expect(query.startIndex).toBe(24);
    expect(query.limit).toBe(96);
    expect(state.items).toHaveLength(126);
    expect(state.items[0].id).toBe('item-24');
    expect(state.items[96].id).toBe('item-120');
    expect(state.start).toBe(24);
    // Column 2 of the row just above: 96 + 2 - 6.
    expect(props.setFocusedIndex).toHaveBeenCalledWith(92);
    act(() => {
      jest.advanceTimersByTime(300);
    });
    expect(scrollToIndex).toHaveBeenCalledWith(
      expect.objectContaining({index: 92}),
    );
  });

  it('stops at the top of the library', async () => {
    mockGetItemsPage.mockResolvedValue({
      items: makeItems(0, 4),
      totalRecordCount: 500,
    });
    const {hook, state, props} = setup(4, makeItems(4, 30));

    await act(async () => {
      await hook.result.current(5, COLUMNS);
    });

    expect(mockGetItemsPage.mock.calls[0][4].startIndex).toBe(0);
    expect(state.start).toBe(0);
    expect(state.items[0].id).toBe('item-0');
    expect(props.setFocusedIndex).toHaveBeenCalledWith(3);
  });

  it('does nothing at the top of the library', async () => {
    const {hook} = setup(0, makeItems(0, 30));
    await act(async () => {
      await hook.result.current(1, COLUMNS);
    });
    expect(mockGetItemsPage).not.toHaveBeenCalled();
  });

  it('drops the rows if focus has moved on before they arrive', async () => {
    let resolve!: (v: unknown) => void;
    mockGetItemsPage.mockReturnValue(
      new Promise((r) => {
        resolve = r;
      }),
    );
    const {hook, props} = setup(120, makeItems(120, 30));
    let call!: Promise<void>;
    act(() => {
      call = hook.result.current(2, COLUMNS);
    });
    props.loadGenerationRef.current += 1;
    await act(async () => {
      resolve({items: makeItems(24, 96), totalRecordCount: 500});
      await call;
    });
    expect(props.setItems).not.toHaveBeenCalled();
    expect(props.setFocusedIndex).not.toHaveBeenCalled();
  });
});
