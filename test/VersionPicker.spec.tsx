import React from 'react';
import {act, fireEvent, render} from '@testing-library/react-native';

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

const options: VersionOption[] = [
  {id: 'a', name: 'Theatrical cut', detail: '1080p · 4.2 GB'},
  {id: 'b', name: 'Extended cut', detail: '4K · HDR10 · 9.8 GB'},
];

describe('VersionPicker', () => {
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
});
