import React from 'react';
import {Dimensions, StyleSheet} from 'react-native';
import {act, fireEvent, render} from '@testing-library/react-native';

import {PosterActionMenu} from '../src/components/posterActions/PosterActionMenu';
import type {PosterAction} from '../src/components/posterActions/actions';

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
          requestTVFocus: mockRequestFocus,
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

const actions: PosterAction[] = [
  {id: 'play', label: 'Play'},
  {id: 'markWatched', label: 'Mark as watched'},
  {id: 'details', label: 'Details'},
];

const screenWidth = Dimensions.get('window').width;
const nearLeft = {x: 40, y: 100, width: 120, height: 180};
const nearRight = {x: screenWidth - 160, y: 100, width: 120, height: 180};

const renderMenu = (
  anchor = nearLeft,
  onSelect = jest.fn(),
  onClose = jest.fn(),
) =>
  render(
    <PosterActionMenu
      actions={actions}
      anchor={anchor}
      onClose={onClose}
      onSelect={onSelect}
    />,
  );

beforeEach(() => {
  mockRequestFocus.mockClear();
  mockBackListeners.length = 0;
});

describe('PosterActionMenu', () => {
  it('renders one row per action in order', () => {
    const screen = renderMenu();
    const rows = screen.getAllByRole('button');

    expect(rows.map((row) => row.props.testID)).toEqual([
      'poster-action-play',
      'poster-action-markWatched',
      'poster-action-details',
    ]);
    expect(screen.getByText('Mark as watched')).toBeTruthy();
  });

  it('first row has preferred focus', () => {
    const screen = renderMenu();

    expect(
      screen.getByTestId('poster-action-play').props.hasTVPreferredFocus,
    ).toBe(true);
    expect(
      screen.getByTestId('poster-action-details').props.hasTVPreferredFocus,
    ).toBeFalsy();
  });

  it('Back calls onClose', () => {
    const onClose = jest.fn();
    renderMenu(nearLeft, jest.fn(), onClose);

    let handled = false;
    act(() => {
      handled = mockBackListeners[mockBackListeners.length - 1]();
    });

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(handled).toBe(true);
  });

  it('selecting a row calls onSelect with its id', () => {
    const onSelect = jest.fn();
    const screen = renderMenu(nearLeft, onSelect);

    fireEvent.press(screen.getByTestId('poster-action-markWatched'));

    expect(onSelect).toHaveBeenCalledWith('markWatched');
  });

  it('sits right of the poster when there is room', () => {
    const screen = renderMenu(nearLeft);
    const panel = StyleSheet.flatten(
      screen.getByTestId('poster-action-menu').props.style,
    );

    expect(panel.left).toBeGreaterThanOrEqual(nearLeft.x + nearLeft.width);
  });

  it('sits left of the poster when the poster is near the right edge', () => {
    const screen = renderMenu(nearRight);
    const panel = StyleSheet.flatten(
      screen.getByTestId('poster-action-menu').props.style,
    );

    expect(panel.left + panel.width).toBeLessThanOrEqual(nearRight.x);
  });

  it('first row asks for focus after opening', () => {
    jest.useFakeTimers();
    renderMenu();
    expect(mockRequestFocus).not.toHaveBeenCalled();

    act(() => {
      jest.advanceTimersByTime(120);
    });

    expect(mockRequestFocus).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  it('stays on screen for a poster in the bottom row', () => {
    const {height} = Dimensions.get('window');
    const screen = renderMenu({...nearLeft, y: height - 100});
    const panel = StyleSheet.flatten(
      screen.getByTestId('poster-action-menu').props.style,
    );

    // Three 56 dp rows and 16 dp of padding, with a 24 dp margin below.
    expect(panel.top + 3 * 56 + 16).toBeLessThanOrEqual(height - 24);
  });

  it('never goes past the left edge', () => {
    const screen = renderMenu({x: 0, y: 100, width: 100, height: 150});
    const panel = StyleSheet.flatten(
      screen.getByTestId('poster-action-menu').props.style,
    );

    expect(panel.left).toBeGreaterThanOrEqual(24);
  });
});
