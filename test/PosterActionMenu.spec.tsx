import React from 'react';
import {Dimensions, StyleSheet} from 'react-native';
import {act, fireEvent, render} from '@testing-library/react-native';

import {PosterActionMenu} from '../src/components/posterActions/PosterActionMenu';
import type {PosterAction} from '../src/components/posterActions/actions';

const mockBackListeners: Array<() => boolean> = [];
let mockTvHandler:
  | ((event: {eventType?: string; eventKeyAction?: number}) => void)
  | null = null;

jest.mock('@amazon-devices/react-native-kepler', () => {
  const MockReact = require('react');
  const {View} = require('react-native');
  return {
    TVFocusGuideView: (props: Record<string, unknown>) =>
      MockReact.createElement(View, props),
    useTVEventHandler: (handler: typeof mockTvHandler) => {
      mockTvHandler = handler;
    },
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

const selectKey = (atMs: number, phase: 'down' | 'up') => {
  jest.setSystemTime(atMs);
  act(() => {
    mockTvHandler?.({
      eventType: 'select',
      eventKeyAction: phase === 'up' ? 1 : 0,
    });
  });
};

beforeEach(() => {
  jest.useFakeTimers({now: 0});
  mockTvHandler = null;
  mockRequestFocus.mockClear();
  mockBackListeners.length = 0;
});

afterEach(() => {
  jest.useRealTimers();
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

    selectKey(800, 'down');
    fireEvent.press(screen.getByTestId('poster-action-markWatched'));

    expect(onSelect).toHaveBeenCalledWith('markWatched');
  });

  it('ignores the release of the Select hold that opened it', () => {
    const onSelect = jest.fn();
    const screen = renderMenu(nearLeft, onSelect);

    // Still held: the remote repeats the key-down, then lets go.
    selectKey(60, 'down');
    selectKey(120, 'down');
    selectKey(450, 'up');
    fireEvent.press(screen.getByTestId('poster-action-play'));

    expect(onSelect).not.toHaveBeenCalled();
  });

  it('takes a fresh Select press after the hold is released', () => {
    const onSelect = jest.fn();
    const screen = renderMenu(nearLeft, onSelect);

    selectKey(60, 'down');
    selectKey(450, 'up');
    selectKey(1200, 'down');
    fireEvent.press(screen.getByTestId('poster-action-play'));

    expect(onSelect).toHaveBeenCalledWith('play');
  });

  it('takes the raw enter key name too', () => {
    const onSelect = jest.fn();
    const screen = renderMenu(nearLeft, onSelect);

    jest.setSystemTime(900);
    act(() => mockTvHandler?.({eventType: 'enter', eventKeyAction: 0}));
    fireEvent.press(screen.getByTestId('poster-action-play'));

    expect(onSelect).toHaveBeenCalledWith('play');
  });

  it('is wide enough for a long label on one line', () => {
    const screen = renderMenu(nearLeft);
    const panel = StyleSheet.flatten(
      screen.getByTestId('poster-action-menu').props.style,
    );

    expect(panel.width).toBeGreaterThanOrEqual(320);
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
