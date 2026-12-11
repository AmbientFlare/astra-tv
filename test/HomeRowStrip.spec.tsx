import React from 'react';
import {act, fireEvent, render} from '@testing-library/react-native';
import {useTVEventHandler} from '@amazon-devices/react-native-kepler';
import {HomeRow} from '../src/screens/HomeScreen/HomeRow';
import type {HomeRowModel} from '../src/screens/HomeScreen/rows';

const row = (id: 'latestMovies' | 'latestShows'): HomeRowModel => ({
  id,
  title: id,
  shape: 'poster',
  items: [0, 1, 2].map((n) => ({
    id: `${id}-${n}`,
    name: `Sample ${n}`,
    type: 'Movie',
  })),
});

const props = {
  accent: '#7B61FF',
  nextUpIds: new Set<string>(),
  spoiler: 'off' as const,
  onCardFocus: jest.fn(),
  onCardBlur: jest.fn(),
  onActivate: jest.fn(),
  onOpenItem: jest.fn(),
  registerCard: jest.fn(),
  registerRow: jest.fn(),
};

const press = (eventType: string) =>
  act(() => {
    jest
      .mocked(useTVEventHandler)
      .mock.calls.at(-1)![0]({
        eventType,
        eventKeyAction: 0,
      } as never);
  });

it('starts a recycled row at its own first item, not the last row’s column', () => {
  const view = render(<HomeRow row={row('latestMovies')} {...props} />);
  fireEvent(view.getByTestId('row-wide-latestMovies'), 'focus');
  press('right');
  fireEvent(view.getByTestId('row-wide-latestMovies'), 'blur');
  // The row list hands the same cell to another row.
  view.rerender(<HomeRow row={row('latestShows')} {...props} />);
  fireEvent(view.getByTestId('row-wide-latestShows'), 'focus');
  expect(props.onCardFocus).toHaveBeenLastCalledWith(
    expect.objectContaining({id: 'latestShows'}),
    0,
  );
});
