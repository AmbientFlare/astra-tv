import React from 'react';
import {act, fireEvent, render} from '@testing-library/react-native';
import {RowStrip} from '../src/screens/HomeScreen/RowStrip';
import type {HomeRowModel} from '../src/screens/HomeScreen/rows';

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
