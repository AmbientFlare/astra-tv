import React from 'react';
import {act, fireEvent, render} from '@testing-library/react-native';
import {RowStrip} from '../src/screens/HomeScreen/RowStrip';
import type {HomeRowModel} from '../src/screens/HomeScreen/rows';
import {NARROW} from '../src/screens/HomeScreen/rowStrip';

// Counts renders of the details block while keeping its real memo boundary:
// a render only reaches the counter when the details props changed.
const mockDetailsRenders = {count: 0};
jest.mock('../src/screens/HomeScreen/RowDetails', () => {
  const ReactActual = jest.requireActual('react');
  const actual = jest.requireActual('../src/screens/HomeScreen/RowDetails');
  return {
    RowDetails: ReactActual.memo((props: object) => {
      mockDetailsRenders.count += 1;
      return ReactActual.createElement(actual.RowDetails, props);
    }),
  };
});

// Counts every draw of a case's poster: the stand-in has no memo of its
// own, so a count goes up each time the case around it draws again.
const mockPosterDraws = new Map<string, number>();
jest.mock('@astra/home-native', () => {
  const MockReact = jest.requireActual('react');
  const actual = jest.requireActual('@astra/home-native');
  return {
    ...actual,
    AstraCardArt: (props: Record<string, any>) => {
      if (props.width === mockNarrowWidth()) {
        const id = String(props.imageUrl).match(/Items\/(\w+)\//)?.[1];
        mockPosterDraws.set(
          String(id),
          (mockPosterDraws.get(String(id)) ?? 0) + 1,
        );
      }
      return MockReact.createElement(actual.AstraCardArt, props);
    },
  };
});
const mockNarrowWidth = () => NARROW.width;

const model: HomeRowModel = {
  id: 'latestMovies',
  title: 'Recently Added Movies',
  shape: 'poster',
  items: Array.from({length: 6}, (_, i) => ({
    id: `f${i}`,
    name: `Sample Film ${i}`,
    type: 'Movie' as const,
    imageUrl: `https://x/Items/f${i}/Images/Primary`,
  })),
};

const nextUpIds = new Set<string>();
const noop = () => undefined;
const strip = (column: number) => (
  <RowStrip
    row={model}
    column={column}
    focused
    accent="#7B61FF"
    badges
    spoiler="off"
    nextUpIds={nextUpIds}
    onColumnChange={noop}
    onSelect={noop}
    onSeeAll={noop}
    onMenu={noop}
    onEdgeLeft={noop}
  />
);

beforeEach(() => {
  jest.useFakeTimers();
  mockDetailsRenders.count = 0;
  mockPosterDraws.clear();
});
afterEach(() => jest.useRealTimers());

describe('RowStrip render work', () => {
  it('leaves the details alone until the delayed column catches up', () => {
    const view = render(strip(0));
    fireEvent(view.getByTestId('row-wide-latestMovies'), 'focus');
    const before = mockDetailsRenders.count;

    view.rerender(strip(1));
    expect(mockDetailsRenders.count).toBe(before);

    act(() => {
      jest.runOnlyPendingTimers();
    });
    expect(mockDetailsRenders.count).toBe(before + 1);
  });
});

describe('RowStrip case redraws', () => {
  const wideModel: HomeRowModel = {
    ...model,
    items: Array.from({length: 14}, (_, i) => ({
      id: `f${i}`,
      name: `Sample Film ${i}`,
      type: 'Movie' as const,
      imageUrl: `https://x/Items/f${i}/Images/Primary`,
    })),
  };
  const wideStrip = (column: number) => (
    <RowStrip
      row={wideModel}
      column={column}
      focused
      accent="#7B61FF"
      badges
      spoiler="off"
      nextUpIds={nextUpIds}
      onColumnChange={noop}
      onSelect={noop}
      onSeeAll={noop}
      onMenu={noop}
      onEdgeLeft={noop}
    />
  );
  const redrawnSince = (before: Map<string, number>) =>
    [...before.keys()]
      .filter((id) => mockPosterDraws.get(id) !== before.get(id))
      .sort();

  it('leaves every case alone on a press, before the details catch up', () => {
    const view = render(wideStrip(3));
    fireEvent(view.getByTestId('row-wide-latestMovies'), 'focus');
    act(() => {
      jest.runOnlyPendingTimers();
    });
    const before = new Map(mockPosterDraws);
    expect(before.get('f3')).toBeGreaterThan(0);

    view.rerender(wideStrip(4));
    expect(redrawnSince(before)).toEqual([]);
  });

  it('redraws only the cases whose wide art changed once they catch up', () => {
    const view = render(wideStrip(3));
    fireEvent(view.getByTestId('row-wide-latestMovies'), 'focus');
    act(() => {
      jest.runOnlyPendingTimers();
    });
    view.rerender(wideStrip(4));
    const before = new Map(mockPosterDraws);

    act(() => {
      jest.runOnlyPendingTimers();
    });
    // The spot's art and its neighbours' move from 2-4 to 3-5.
    expect(redrawnSince(before)).toEqual(['f2', 'f3', 'f4', 'f5']);
  });
});
