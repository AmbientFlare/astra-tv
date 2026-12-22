import React from 'react';
import {Animated, StyleSheet} from 'react-native';
import {act, fireEvent, render, within} from '@testing-library/react-native';
import {useTVEventHandler} from '@amazon-devices/react-native-kepler';
import {HomeRow} from '../src/screens/HomeScreen/HomeRow';
import {
  DETAILS_RUN_DELAY_MS,
  RowStrip,
} from '../src/screens/HomeScreen/RowStrip';
import {
  BELT_DIM,
  BELT_RAISE,
  WIDE,
  beltCenter,
} from '../src/screens/HomeScreen/rowStrip';
import type {HomeRowModel} from '../src/screens/HomeScreen/rows';
import type {JellyfinMediaItem} from '../src/services/jellyfin/types';
import {colors} from '../src/theme';

const film = (n: number): JellyfinMediaItem => ({
  id: `f${n}`,
  name: `Sample Film ${n}`,
  type: 'Movie',
  imageUrl: `https://x/Items/f${n}/Images/Primary`,
  backdropUrl: `https://x/Items/f${n}/Images/Backdrop/0`,
});

const row = (
  count: number,
  extra: Partial<HomeRowModel> = {},
): HomeRowModel => ({
  id: 'latestMovies',
  title: 'Recently Added Movies',
  shape: 'poster',
  items: Array.from({length: count}, (_, i) => film(i)),
  ...extra,
});

const seeAll = {
  kind: 'library' as const,
  libraryId: 'L1',
  sort: {by: 'dateAdded' as const, descending: true},
};

const handlers = () => ({
  onColumnChange: jest.fn(),
  onSelect: jest.fn(),
  onSeeAll: jest.fn(),
  onMenu: jest.fn(),
  onEdgeLeft: jest.fn(),
});

const renderStrip = (
  model: HomeRowModel,
  column: number,
  on = handlers(),
  extra: {
    nextUpIds?: ReadonlySet<string>;
    spoiler?: 'off' | 'blur_thumbs';
  } = {},
) => {
  const ui = (col: number) => (
    <RowStrip
      row={model}
      column={col}
      focused
      accent="#7B61FF"
      badges
      spoiler={extra.spoiler ?? 'off'}
      nextUpIds={extra.nextUpIds ?? new Set()}
      {...on}
    />
  );
  const view = render(ui(column));
  fireEvent(view.getByTestId(`row-wide-${model.id}`), 'focus');
  return {...view, on, rerenderAt: (col: number) => view.rerender(ui(col))};
};

const press = (eventType: string) => {
  const handler = jest.mocked(useTVEventHandler).mock.calls.at(-1)?.[0] as (e: {
    eventType: string;
    eventKeyAction: number;
  }) => void;
  act(() => handler({eventType, eventKeyAction: 0}));
};

/** The item ids on the belt, in order. */
const beltKeys = (belt: {props: {children?: React.ReactNode}}) =>
  React.Children.toArray(belt.props.children).map((child) =>
    String((child as React.ReactElement).key).replace(/^.*\$/, ''),
  );

/** Runs `step` with belt slides finishing at once. */
const settleBelt = <T,>(step: () => T): T => {
  const timing = jest
    .spyOn(Animated, 'timing')
    .mockImplementation((value, config) => ({
      start: () => (value as Animated.Value).setValue(config.toValue as number),
      stop: () => undefined,
      reset: () => undefined,
    }));
  try {
    return step();
  } finally {
    timing.mockRestore();
  }
};

/** A belt cell's resolved transform and opacity. */
const cellStyle = (cell: {props: {style?: unknown}}) => {
  const style = Object.assign(
    {},
    ...[cell.props.style].flat(Infinity).filter(Boolean),
  ) as {transform?: object[]; opacity?: number};
  return Object.assign(
    {opacity: style.opacity},
    ...(style.transform ?? []),
  ) as {
    translateX?: number;
    scale?: number;
    opacity?: number;
  };
};

beforeEach(() => {
  jest.useFakeTimers();
  jest.mocked(useTVEventHandler).mockClear();
});
afterEach(() => jest.useRealTimers());

describe('RowStrip', () => {
  it('moves right one column', () => {
    const {on} = renderStrip(row(5), 0);
    press('right');
    expect(on.onColumnChange).toHaveBeenCalledWith(1);
  });

  it('stays put on Right at the last column', () => {
    const {on} = renderStrip(row(3), 2);
    press('right');
    expect(on.onColumnChange).not.toHaveBeenCalled();
  });

  it('opens the side menu on Left at column 0', () => {
    const {on} = renderStrip(row(3), 0);
    press('left');
    expect(on.onEdgeLeft).toHaveBeenCalled();
    expect(on.onColumnChange).not.toHaveBeenCalled();
  });

  it('opens the matching view when See all is selected', () => {
    const model = row(20, {seeAll});
    const {getByTestId, on, queryByTestId} = renderStrip(model, 20);
    expect(queryByTestId('row-details-latestMovies')).toBeNull();
    fireEvent.press(getByTestId('row-wide-latestMovies'));
    expect(on.onSeeAll).toHaveBeenCalledWith(seeAll);
    expect(on.onSelect).not.toHaveBeenCalled();
  });

  it('selects the item in the wide spot', () => {
    const {getByTestId, on} = renderStrip(row(3), 1);
    fireEvent.press(getByTestId('row-wide-latestMovies'));
    expect(on.onSelect).toHaveBeenCalledWith(
      expect.objectContaining({id: 'f1'}),
    );
  });

  it('blurs a Next Up episode in the wide spot', () => {
    const episode: JellyfinMediaItem = {
      id: 'e1',
      name: 'Sample Episode',
      type: 'Episode',
      seriesName: 'Sample Show',
      imageUrl: 'https://x/Items/e1/Images/Primary',
      primaryImageAspectRatio: 1.78,
    };
    const continueRow: HomeRowModel = {
      id: 'continue',
      title: 'Continue Watching',
      shape: 'landscape',
      items: [episode],
    };
    const {getByTestId} = renderStrip(continueRow, 0, handlers(), {
      nextUpIds: new Set(['e1']),
      spoiler: 'blur_thumbs',
    });
    const art = within(getByTestId('row-wide-art-continue')).getByTestId(
      'native-host',
    );
    expect(art.props.blurred).toBe(true);
  });

  it('slides the belt one case per column and keeps its cells mounted', () => {
    const timing = jest.spyOn(Animated, 'timing');
    const {getByTestId, rerenderAt} = renderStrip(row(8), 2);
    const before = beltKeys(getByTestId('row-belt-latestMovies'));
    rerenderAt(3);
    expect(beltKeys(getByTestId('row-belt-latestMovies'))).toEqual(before);
    expect(timing).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        toValue: 3,
        duration: 180,
        useNativeDriver: true,
      }),
    );
    timing.mockRestore();
  });

  it('leaves the cells far behind the spot unmounted', () => {
    const {getByTestId} = renderStrip(row(20), 12);
    const keys = beltKeys(getByTestId('row-belt-latestMovies'));
    expect(keys[0]).toBe('f10');
    expect(keys).not.toContain('f9');
  });

  it('brings the next case onto the spot at once, raised, its poster showing', () => {
    // A value the native driver has taken over no longer updates here, so
    // every slide in this test finishes at once on the JS side.
    const {getByTestId} = settleBelt(() => {
      const view = renderStrip(row(8), 2);
      view.rerenderAt(3);
      return view;
    });
    const cell = cellStyle(getByTestId('row-cell-f3'));
    expect(cell.translateX).toBe(beltCenter(0, true) - WIDE.width / 2);
    expect(cell.scale).toBe(BELT_RAISE);
    const poster = within(getByTestId('row-cell-f3')).getAllByTestId(
      'native-host',
    )[0];
    expect(poster.props.imageUrl).toContain('/f3/');
  });

  it('drops the case behind the spot into the dimmed sliver', () => {
    const {getByTestId} = renderStrip(row(5), 2);
    const cell = cellStyle(getByTestId('row-cell-f1'));
    expect(cell.translateX).toBe(beltCenter(-1, true) - WIDE.width / 2);
    expect(cell.opacity).toBeCloseTo(BELT_DIM);
    expect(cell.scale).toBe(1);
  });

  it('rings the spot only while the row has focus', () => {
    const {queryByTestId} = renderStrip(row(3), 0);
    expect(queryByTestId('row-ring-latestMovies')).not.toBeNull();
    const plain = render(
      <RowStrip
        row={row(3, {id: 'latestShows'})}
        column={0}
        focused={false}
        accent="#7B61FF"
        badges
        spoiler="off"
        nextUpIds={new Set()}
        {...handlers()}
      />,
    );
    expect(plain.queryByTestId('row-ring-latestShows')).toBeNull();
  });

  it('rings the spot in white, 3 dp wide, like the cast photos', () => {
    const {getByTestId} = renderStrip(row(3), 0);
    expect(
      StyleSheet.flatten(getByTestId('row-ring-latestMovies').props.style),
    ).toMatchObject({borderColor: colors.text.primary, borderWidth: 3});
  });

  it('draws the ring beside the spot, not inside it, so the spot cannot clip it', () => {
    const {getByTestId} = renderStrip(row(3), 0);
    const spot = getByTestId('row-wide-latestMovies');
    expect(within(spot).queryByTestId('row-ring-latestMovies')).toBeNull();
    expect(getByTestId('row-ring-latestMovies')).toBeTruthy();
  });

  it('leaves a gap below the heading and above the focused row outline', () => {
    const noop = () => undefined;
    const {getByText, getByTestId} = render(
      <HomeRow
        row={row(2, {
          id: 'continue',
          title: 'Continue Watching',
          shape: 'landscape',
        })}
        accent="#7B61FF"
        nextUpIds={new Set()}
        spoiler="off"
        onCardFocus={noop}
        onCardBlur={noop}
        onActivate={noop}
        onOpenItem={noop}
        registerCard={noop}
        registerRow={noop}
      />,
    );
    fireEvent(getByTestId('row-wide-continue'), 'focus');
    const heading = StyleSheet.flatten(
      getByText('Continue Watching').props.style,
    );
    const ring = StyleSheet.flatten(getByTestId('row-ring-continue').props.style);
    expect(heading.marginBottom + ring.top).toBeCloseTo(5);
  });

  it('updates the wide spot 120 ms after the last press', () => {
    const {getByTestId, rerenderAt} = renderStrip(row(8), 2);
    const wideUrl = () =>
      within(getByTestId('row-wide-art-latestMovies')).getByTestId(
        'native-host',
      ).props.imageUrl as string;
    expect(wideUrl()).toContain('/f2/');
    rerenderAt(3);
    expect(wideUrl()).toContain('/f2/');
    act(() => jest.advanceTimersByTime(120));
    expect(wideUrl()).toContain('/f3/');
  });

  it('loads the wide art either side of the spot, unseen until the belt reaches it', () => {
    const {getByTestId, queryByTestId} = settleBelt(() =>
      renderStrip(row(8), 2),
    );
    for (const n of [1, 3]) {
      const layer = getByTestId(`row-wide-art-latestMovies-${n}`);
      expect(
        within(getByTestId(`row-cell-f${n}`)).getByTestId(
          `row-wide-art-latestMovies-${n}`,
        ),
      ).toBe(layer);
      expect(within(layer).getByTestId('native-host').props.imageUrl).toContain(
        `/f${n}/`,
      );
      expect(cellStyle(layer).opacity).toBe(0);
    }
    expect(queryByTestId('row-wide-art-latestMovies-4')).toBeNull();
  });

  it('crossfades the wide art from one case to the next as the belt slides', () => {
    const view = settleBelt(() => renderStrip(row(8), 2));
    // Stop the slide halfway.
    const timing = jest
      .spyOn(Animated, 'timing')
      .mockImplementation((value, config) => ({
        start: () =>
          (value as Animated.Value).setValue(
            ((config.toValue as number) + 2) / 2,
          ),
        stop: () => undefined,
        reset: () => undefined,
      }));
    try {
      view.rerenderAt(3);
    } finally {
      timing.mockRestore();
    }
    const outgoing = cellStyle(view.getByTestId('row-wide-art-latestMovies'));
    const incoming = cellStyle(view.getByTestId('row-wide-art-latestMovies-3'));
    expect(outgoing.opacity).toBeCloseTo(0.5);
    expect(incoming.opacity).toBeCloseTo(0.5);
  });

  it("hides the last case's details while a held press runs on", () => {
    const {getByTestId, rerenderAt} = renderStrip(row(8), 2);
    const box = () => cellStyle(getByTestId('row-details-box-latestMovies'));
    rerenderAt(3);
    expect(box().opacity).toBe(1);
    act(() => jest.advanceTimersByTime(190));
    rerenderAt(4);
    expect(box().opacity).toBe(0);
    act(() => jest.advanceTimersByTime(DETAILS_RUN_DELAY_MS));
    expect(box().opacity).toBe(1);
    expect(
      within(getByTestId('row-details-latestMovies')).queryByText(
        'Sample Film 4',
      ),
    ).not.toBeNull();
  });

  it('waits for a run of presses to stop before updating the wide spot', () => {
    const {getByTestId, rerenderAt} = renderStrip(row(8), 2);
    const wideUrl = () =>
      within(getByTestId('row-wide-art-latestMovies')).getByTestId(
        'native-host',
      ).props.imageUrl as string;
    rerenderAt(3);
    act(() => jest.advanceTimersByTime(190));
    expect(wideUrl()).toContain('/f3/');
    rerenderAt(4);
    act(() => jest.advanceTimersByTime(190));
    rerenderAt(5);
    act(() => jest.advanceTimersByTime(190));
    expect(wideUrl()).toContain('/f3/');
    act(() => jest.advanceTimersByTime(DETAILS_RUN_DELAY_MS - 190));
    expect(wideUrl()).toContain('/f5/');
  });
});
