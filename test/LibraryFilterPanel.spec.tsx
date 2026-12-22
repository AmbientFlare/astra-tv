import React from 'react';
import {act, fireEvent, render} from '@testing-library/react-native';

import {FilterPanel} from '../src/screens/LibraryScreen/FilterPanel';
import {
  EMPTY_FILTERS,
  type LibraryFilters,
} from '../src/screens/LibraryScreen/libraryQuery';

const mockBackListeners: Array<() => boolean> = [];

jest.mock('@amazon-devices/react-native-kepler', () => {
  const MockReact = require('react');
  const {View} = require('react-native');
  return {
    TVFocusGuideView: (props: Record<string, unknown>) =>
      MockReact.createElement(View, props),
    useKeplerBackHandler: () => ({
      addEventListener: (_event: string, listener: () => boolean) => {
        mockBackListeners.push(listener);
        return {remove: jest.fn()};
      },
    }),
  };
});

const mockRequestFocus = jest.fn();

jest.mock(
  'react-native/Libraries/Components/Touchable/TouchableOpacity',
  () => {
    const MockReact = require('react');
    const {View} = require('react-native');
    return {
      __esModule: true,
      default: MockReact.forwardRef((props: any, ref: any) => {
        MockReact.useImperativeHandle(ref, () => ({
          requestTVFocus: () => mockRequestFocus(props.testID),
        }));
        return MockReact.createElement(
          View,
          {...props, accessible: true},
          props.children,
        );
      }),
    };
  },
);

const genres = [
  {id: 'g1', name: 'Gloomvale'},
  {id: 'g2', name: 'Skyharbor'},
];

const setup = (filters: LibraryFilters = EMPTY_FILTERS, ratings = ['PG']) => {
  const onChange = jest.fn();
  const onClose = jest.fn();
  const view = render(
    <FilterPanel
      decades={[2010, 1990]}
      filters={filters}
      genres={genres}
      onChange={onChange}
      onClose={onClose}
      ratings={ratings}
    />,
  );
  return {...view, onChange, onClose};
};

const pressBack = () =>
  act(() => {
    mockBackListeners[mockBackListeners.length - 1]();
  });

describe('FilterPanel', () => {
  beforeEach(() => {
    mockBackListeners.length = 0;
    mockRequestFocus.mockClear();
  });

  it("top level shows each row's current value", () => {
    const {getByTestId} = setup({
      ...EMPTY_FILTERS,
      watched: 'unwatched',
      genreIds: ['g1', 'g2'],
      quality: '4k',
    });
    expect(getByTestId('filter-row-watched')).toHaveTextContent(
      'WatchedUnwatched',
    );
    expect(getByTestId('filter-row-genres')).toHaveTextContent(
      'Genres2 selected',
    );
    expect(getByTestId('filter-row-decades')).toHaveTextContent('DecadeAny');
    expect(getByTestId('filter-row-ratings')).toHaveTextContent(
      'Age ratingAny',
    );
    expect(getByTestId('filter-row-quality')).toHaveTextContent('Quality4K');
  });

  it('rows with no values are left out', () => {
    const {queryByTestId} = setup(EMPTY_FILTERS, []);
    expect(queryByTestId('filter-row-ratings')).toBeNull();
    expect(queryByTestId('filter-row-watched')).not.toBeNull();
  });

  it('choosing two genres reports both ids', () => {
    const {getByTestId, onChange, rerender} = setup();
    fireEvent.press(getByTestId('filter-row-genres'));
    fireEvent.press(getByTestId('filter-option-g1'));
    expect(onChange).toHaveBeenLastCalledWith({
      ...EMPTY_FILTERS,
      genreIds: ['g1'],
    });
    rerender(
      <FilterPanel
        decades={[]}
        filters={{...EMPTY_FILTERS, genreIds: ['g1']}}
        genres={genres}
        onChange={onChange}
        onClose={jest.fn()}
        ratings={[]}
      />,
    );
    fireEvent.press(getByTestId('filter-option-g2'));
    expect(onChange).toHaveBeenLastCalledWith({
      ...EMPTY_FILTERS,
      genreIds: ['g1', 'g2'],
    });
  });

  it('Back inside a drill-in returns to the top level', () => {
    const {getByTestId, onClose} = setup();
    fireEvent.press(getByTestId('filter-row-quality'));
    pressBack();
    expect(getByTestId('filter-row-quality')).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    pressBack();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('takes focus on open and again after a drill-in', () => {
    jest.useFakeTimers();
    const {getByTestId} = setup();
    act(() => {
      jest.advanceTimersByTime(120);
    });
    expect(mockRequestFocus).toHaveBeenCalledTimes(1);
    fireEvent.press(getByTestId('filter-row-quality'));
    act(() => {
      jest.advanceTimersByTime(120);
    });
    expect(mockRequestFocus).toHaveBeenCalledTimes(2);
    jest.useRealTimers();
  });

  it('Back from a drill-in focuses the row you came from', () => {
    jest.useFakeTimers();
    const {getByTestId} = setup();
    act(() => {
      jest.advanceTimersByTime(120);
    });
    expect(mockRequestFocus).toHaveBeenLastCalledWith('filter-row-watched');
    fireEvent.press(getByTestId('filter-row-quality'));
    act(() => {
      jest.advanceTimersByTime(120);
    });
    expect(mockRequestFocus).toHaveBeenLastCalledWith('filter-back');
    pressBack();
    act(() => {
      jest.advanceTimersByTime(120);
    });
    expect(mockRequestFocus).toHaveBeenLastCalledWith('filter-row-quality');
    jest.useRealTimers();
  });

  it('Clear all resets to EMPTY_FILTERS and hides itself', () => {
    const active = {...EMPTY_FILTERS, favorites: true};
    const {getByTestId, queryByTestId, onChange, rerender} = setup(active);
    fireEvent.press(getByTestId('filter-clear'));
    expect(onChange).toHaveBeenCalledWith(EMPTY_FILTERS);
    rerender(
      <FilterPanel
        decades={[]}
        filters={EMPTY_FILTERS}
        genres={genres}
        onChange={onChange}
        onClose={jest.fn()}
        ratings={[]}
      />,
    );
    expect(queryByTestId('filter-clear')).toBeNull();
  });

  it('hides Clear all when nothing is filtered', () => {
    expect(setup().queryByTestId('filter-clear')).toBeNull();
  });
});
