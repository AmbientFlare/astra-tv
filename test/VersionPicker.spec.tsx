import React from 'react';
import {act, fireEvent, render} from '@testing-library/react-native';
import {ScrollView, StyleSheet} from 'react-native';

import {VersionPicker} from '../src/components/versionPicker/VersionPicker';
import type {VersionOption} from '../src/components/versionPicker/versions';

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

const options: VersionOption[] = [
  {id: 'a', name: 'Theatrical cut', detail: '1080p · 4.2 GB'},
  {id: 'b', name: 'Extended cut', detail: '4K · HDR10 · 9.8 GB'},
];

describe('VersionPicker', () => {
  beforeEach(() => mockRequestFocus.mockClear());

  it('lists name and detail per option', () => {
    const screen = render(
      <VersionPicker
        onClose={jest.fn()}
        onPick={jest.fn()}
        options={options}
        title="Play which version?"
      />,
    );

    expect(screen.getByText('Play which version?')).toBeTruthy();
    expect(screen.getByText('Theatrical cut')).toBeTruthy();
    expect(screen.getByText('1080p · 4.2 GB')).toBeTruthy();
    expect(screen.getByText('Extended cut')).toBeTruthy();
    expect(screen.getByText('4K · HDR10 · 9.8 GB')).toBeTruthy();
  });

  it('picking calls onPick with the id', () => {
    const onPick = jest.fn();
    const screen = render(
      <VersionPicker
        onClose={jest.fn()}
        onPick={onPick}
        options={options}
        title="Play which version?"
      />,
    );

    fireEvent.press(screen.getByTestId('version-option-b'));

    expect(onPick).toHaveBeenCalledWith('b');
  });

  it('Back calls onClose', () => {
    const onClose = jest.fn();
    render(
      <VersionPicker
        onClose={onClose}
        onPick={jest.fn()}
        options={options}
        title="Play which version?"
      />,
    );

    act(() => {
      mockBackListeners[mockBackListeners.length - 1]();
    });

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('first row asks for focus after opening', () => {
    jest.useFakeTimers();
    render(
      <VersionPicker
        onClose={jest.fn()}
        onPick={jest.fn()}
        options={options}
        title="Play which version?"
      />,
    );
    expect(mockRequestFocus).not.toHaveBeenCalled();

    act(() => {
      jest.advanceTimersByTime(120);
    });

    expect(mockRequestFocus).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  it('opens on the ticked row, not the first', () => {
    jest.useFakeTimers();
    const screen = render(
      <VersionPicker
        onClose={jest.fn()}
        onPick={jest.fn()}
        options={[options[0], {...options[1], selected: true}]}
        title="Play which version?"
      />,
    );
    expect(
      screen.getByTestId('version-option-b').props.hasTVPreferredFocus,
    ).toBe(true);
    expect(
      screen.getByTestId('version-option-a').props.hasTVPreferredFocus,
    ).toBe(false);
    act(() => {
      jest.advanceTimersByTime(120);
    });
    // The handle is on the ticked row, so it is the one asked to take focus.
    expect(mockRequestFocus).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  it('brings a ticked row far down the list into view as it opens', () => {
    const many: VersionOption[] = Array.from({length: 14}, (_, i) => ({
      id: `s${i}`,
      name: `Track ${i}`,
      detail: '',
      selected: i === 11,
    }));
    const screen = render(
      <VersionPicker
        onClose={jest.fn()}
        onPick={jest.fn()}
        options={many}
        title="Choose subtitles"
      />,
    );
    const list = screen.UNSAFE_getByType(ScrollView);
    const scroll = list.instance as {scrollTo: jest.Mock};
    scroll.scrollTo = jest.fn();
    fireEvent(list, 'layout', {
      nativeEvent: {layout: {x: 0, y: 0, width: 360, height: 200}},
    });
    many.forEach((option, i) =>
      fireEvent(screen.getByTestId(`version-option-${option.id}`), 'layout', {
        nativeEvent: {layout: {x: 0, y: i * 36, width: 360, height: 36}},
      }),
    );
    // Focus only moves to a row the list can see, so the list scrolls to
    // the ticked row once it is laid out, before focus is asked for.
    expect(scroll.scrollTo).toHaveBeenCalled();
    const {y} = scroll.scrollTo.mock.calls[0][0];
    // Row 11 spans 396-432; it must sit inside the 200 dp window.
    expect(y).toBeLessThanOrEqual(396);
    expect(y + 200).toBeGreaterThanOrEqual(432);
  });

  it('is sized like the pages: 13 dp title, 12 dp names, rows about 34 tall', () => {
    const screen = render(
      <VersionPicker
        onClose={jest.fn()}
        onPick={jest.fn()}
        options={options}
        title="Play which version?"
      />,
    );
    const size = (text: string) =>
      StyleSheet.flatten(screen.getByText(text).props.style).fontSize;

    expect(size('Play which version?')).toBeLessThanOrEqual(13);
    expect(size('Theatrical cut')).toBeLessThanOrEqual(12);
    expect(size('1080p · 4.2 GB')).toBeLessThanOrEqual(10);
    expect(
      StyleSheet.flatten(screen.getByTestId('version-option-a').props.style)
        .minHeight,
    ).toBeLessThanOrEqual(36);
  });

  it('a long list scrolls to keep the focused row on screen', () => {
    const many: VersionOption[] = Array.from({length: 14}, (_, i) => ({
      id: `s${i}`,
      name: `Track ${i}`,
      detail: '',
    }));
    const screen = render(
      <VersionPicker
        onClose={jest.fn()}
        onPick={jest.fn()}
        options={many}
        title="Choose subtitles"
      />,
    );
    const list = screen.UNSAFE_getByType(ScrollView);
    const scroll = list.instance as {scrollTo: jest.Mock};
    scroll.scrollTo = jest.fn();
    fireEvent(list, 'layout', {
      nativeEvent: {layout: {x: 0, y: 0, width: 360, height: 200}},
    });
    many.forEach((option, i) =>
      fireEvent(screen.getByTestId(`version-option-${option.id}`), 'layout', {
        nativeEvent: {layout: {x: 0, y: i * 36, width: 360, height: 36}},
      }),
    );

    fireEvent(screen.getByTestId('version-option-s2'), 'focus');
    expect(scroll.scrollTo).not.toHaveBeenCalled();

    fireEvent(screen.getByTestId('version-option-s10'), 'focus');
    expect(scroll.scrollTo).toHaveBeenCalledWith(
      expect.objectContaining({y: expect.any(Number)}),
    );
    const {y} = scroll.scrollTo.mock.calls[0][0];
    // Row 10 spans 360-396; it must sit inside the 200 dp window.
    expect(y).toBeLessThanOrEqual(360);
    expect(y + 200).toBeGreaterThanOrEqual(396);
  });
});
