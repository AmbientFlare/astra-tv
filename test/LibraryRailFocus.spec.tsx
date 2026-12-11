import React from 'react';
import {act, render, renderHook, screen} from '@testing-library/react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {FlashList} from '@shopify/flash-list';
import {LibraryGrid} from '../src/screens/LibraryScreen/LibraryGrid';
import {useLibraryJump} from '../src/screens/LibraryScreen/useLibraryJump';
import type {JellyfinMediaItem} from '../src/services/jellyfin/types';

const mockGetItemsPage = jest.fn();
jest.mock('../src/services/jellyfin', () => ({
  ...jest.requireActual('../src/services/jellyfin'),
  getItemsPage: (...args: unknown[]) => mockGetItemsPage(...args),
}));

const cards = () => ({
  refFor: () => () => undefined,
  focusedIndexRef: {current: 0},
  focusedCardRef: {current: null},
  firstCardRef: {current: null},
});

const makeItems = (from: number, count: number): JellyfinMediaItem[] =>
  Array.from({length: count}, (_, i) => ({
    id: `item-${from + i}`,
    name: `Sample ${from + i}`,
    type: 'Movie',
  })) as JellyfinMediaItem[];

describe('library grid edges', () => {
  it('keeps DOWN on the last row in the grid instead of sending it to the A–Z bar', () => {
    render(
      <LibraryGrid
        items={makeItems(0, 3)}
        view="posters"
        gridRef={{current: null}}
        cards={cards()}
        onFocusCard={() => {}}
        onPressCard={() => {}}
        onMenuCard={() => {}}
        onEndReached={() => {}}
      />,
    );
    expect(screen.UNSAFE_getByType(TVFocusGuideView).props.trapFocusDown).toBe(
      true,
    );
  });
});

describe('the grid while focus runs through it', () => {
  const gridProps = () => {
    render(
      <LibraryGrid
        items={makeItems(0, 30)}
        view="posters"
        gridRef={{current: null}}
        cards={cards()}
        onFocusCard={() => {}}
        onPressCard={() => {}}
        onMenuCard={() => {}}
        onEndReached={() => {}}
      />,
    );
    return screen.UNSAFE_getByType(FlashList).props;
  };

  it('does not shift the scroll to hold cards in place', () => {
    expect(gridProps().maintainVisibleContentPosition).toEqual({
      disabled: true,
    });
  });

  it('does not hand a card view that scrolled away to another title', () => {
    expect(gridProps().maxItemsInRecyclePool).toBe(0);
  });

  it('draws well past the screen edge', () => {
    expect(gridProps().drawDistance).toBeGreaterThanOrEqual(600);
  });

  // A held key moves a row each pace; rows not drawn yet when focus gets
  // there let the TV send focus to whatever card is drawn, far away.
  it('draws enough rows ahead for a held key to stay on drawn rows', () => {
    expect(gridProps().drawDistance).toBeGreaterThanOrEqual(1400);
  });
});

describe('jumping through the A–Z bar', () => {
  const deferred = () => {
    let resolve!: (value: unknown) => void;
    const promise = new Promise((r) => {
      resolve = r;
    });
    return {promise, resolve};
  };

  const setup = (itemsStartIndex = 0, items = makeItems(0, 10)) => {
    const scrollToIndex = jest.fn();
    const requestTVFocus = jest.fn();
    const props = {
      serverProfile: {
        serverUrl: 'http://server.invalid',
        accessToken: 'token',
        userId: 'user',
      } as never,
      libraryId: 'lib',
      filterQuery: {} as never,
      imageType: 'Primary' as const,
      searchTerm: '',
      sortBy: 'name' as never,
      sortDescending: false,
      totalCount: 100,
      itemsStartIndex,
      itemsRef: {current: items},
      loadGenerationRef: {current: 0},
      nextPageStartRef: {current: items.length},
      setItems: jest.fn(),
      setItemsStartIndex: jest.fn(),
      setTotalCount: jest.fn(),
      setLoading: jest.fn(),
      setFocusedIndex: jest.fn(),
      setFocusedItem: jest.fn(),
      ensureDetails: jest.fn(() => Promise.resolve()),
      mountedRef: {current: true},
      gridRef: {current: {scrollToIndex}},
      focusedCardRef: {current: {requestTVFocus}},
      focusAfterJumpRef: {current: false},
      setActiveLetter: jest.fn(),
    };
    const hook = renderHook((p: typeof props) => useLibraryJump(p), {
      initialProps: props,
    });
    return {hook, props, scrollToIndex, requestTVFocus};
  };

  beforeEach(() => {
    jest.useFakeTimers();
    mockGetItemsPage.mockReset();
  });
  afterEach(() => jest.useRealTimers());

  it('drops a letter still loading once a later letter has been chosen', async () => {
    const page = deferred();
    mockGetItemsPage.mockReturnValue(page.promise);
    const {hook, props, scrollToIndex} = setup();

    let slow!: Promise<void>;
    act(() => {
      slow = hook.result.current(50, 'M', false);
    });
    act(() => {
      hook.result.current(3, 'B', false);
    });
    expect(scrollToIndex).toHaveBeenLastCalledWith(
      expect.objectContaining({index: 3}),
    );

    await act(async () => {
      page.resolve({items: makeItems(50, 10), totalRecordCount: 100});
      await slow;
      jest.advanceTimersByTime(500);
    });

    expect(props.setItems).not.toHaveBeenCalled();
    expect(scrollToIndex).toHaveBeenLastCalledWith(
      expect.objectContaining({index: 3}),
    );
  });

  it('does not scroll back to a loaded letter after the next letter is chosen', async () => {
    mockGetItemsPage.mockResolvedValue({
      items: makeItems(50, 10),
      totalRecordCount: 100,
    });
    const {hook, props, scrollToIndex} = setup();

    await act(async () => {
      await hook.result.current(50, 'M', false);
    });
    expect(props.setItems).toHaveBeenCalledTimes(1);

    // The page for M is now the list; N is on it, two cards in.
    hook.rerender({
      ...props,
      itemsStartIndex: 50,
      itemsRef: {current: makeItems(50, 10)},
    });
    act(() => {
      hook.result.current(52, 'N', false);
    });
    act(() => {
      jest.advanceTimersByTime(500);
    });

    expect(scrollToIndex).toHaveBeenLastCalledWith(
      expect.objectContaining({index: 2}),
    );
  });
});
