import React from 'react';
import {Animated} from 'react-native';
import {act, fireEvent, render, within} from '@testing-library/react-native';
import {useTVEventHandler} from '@amazon-devices/react-native-kepler';
import {
  DETAILS_RUN_DELAY_MS,
  RowStrip,
} from '../src/screens/HomeScreen/RowStrip';
import {stripOffset} from '../src/screens/HomeScreen/rowStrip';
import type {HomeRowModel} from '../src/screens/HomeScreen/rows';
import type {JellyfinMediaItem} from '../src/services/jellyfin/types';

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
    const art = within(getByTestId('row-wide-continue')).getByTestId(
      'native-host',
    );
    expect(art.props.blurred).toBe(true);
  });

  it('moves only the strip between columns 2 and 3', () => {
    const timing = jest.spyOn(Animated, 'timing');
    const {getByTestId, rerenderAt} = renderStrip(row(8), 2);
    const keys = () =>
      React.Children.toArray(
        getByTestId('row-track-latestMovies').props.children,
      ).map((child) => (child as React.ReactElement).key);
    const before = keys();
    rerenderAt(3);
    expect(keys()).toEqual(before);
    expect(keys()[0]).toBe('.0:$f2');
    expect(timing).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        toValue: stripOffset(4),
        duration: 180,
        useNativeDriver: true,
      }),
    );
    timing.mockRestore();
  });

  it('leaves the cells far behind the spot unmounted', () => {
    const {getByTestId} = renderStrip(row(20), 12);
    const track = getByTestId('row-track-latestMovies');
    const keys = React.Children.toArray(track.props.children).map(
      (child) => (child as React.ReactElement).key,
    );
    expect(keys).not.toContain('.0:$f11');
    expect(keys[0]).toBe('.0:$f12');
    expect(track.props.style).toEqual(
      expect.objectContaining({paddingLeft: 12 * 110}),
    );
  });

  it('updates the wide spot 120 ms after the last press', () => {
    const {getByTestId, rerenderAt} = renderStrip(row(8), 2);
    const wideUrl = () =>
      within(getByTestId('row-wide-latestMovies')).getByTestId('native-host')
        .props.imageUrl as string;
    expect(wideUrl()).toContain('/f2/');
    rerenderAt(3);
    expect(wideUrl()).toContain('/f2/');
    act(() => jest.advanceTimersByTime(120));
    expect(wideUrl()).toContain('/f3/');
  });

  it('waits for a run of presses to stop before updating the wide spot', () => {
    const {getByTestId, rerenderAt} = renderStrip(row(8), 2);
    const wideUrl = () =>
      within(getByTestId('row-wide-latestMovies')).getByTestId('native-host')
        .props.imageUrl as string;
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

  it('dims the previous item in the sliver and leaves it empty at column 0', () => {
    const {getByTestId, rerenderAt} = renderStrip(row(5), 0);
    expect(
      within(getByTestId('row-sliver-latestMovies')).queryByTestId(
        'native-host',
      ),
    ).toBeNull();
    rerenderAt(2);
    const sliver = within(getByTestId('row-sliver-latestMovies')).getByTestId(
      'native-host',
    );
    expect(sliver.props.dim).toBe(true);
    expect(sliver.props.imageUrl).toContain('/f1/');
  });
});
