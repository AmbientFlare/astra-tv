import React from 'react';
import {render} from '@testing-library/react-native';
import {AlphaBar} from '../src/screens/LibraryScreen/AlphaBar';

const mockDraws = {n: 0};
jest.mock('../src/components/FocusableItem', () => {
  const ReactActual = jest.requireActual('react');
  const actual = jest.requireActual('../src/components/FocusableItem');
  return {
    ...actual,
    FocusableItem: (props: any) => {
      mockDraws.n += 1;
      return ReactActual.createElement(actual.FocusableItem, props);
    },
  };
});

describe('the A–Z bar while focus moves through the grid', () => {
  const keyRefs = {current: {}};
  const focusedRef = {current: false};
  const onFocusLetter = () => {};
  const onPress = () => {};
  const bar = (activeLetter: 'A' | 'B') => (
    <AlphaBar
      activeLetter={activeLetter}
      keyRefs={keyRefs}
      focusedRef={focusedRef}
      onFocusLetter={onFocusLetter}
      onPress={onPress}
    />
  );

  it('does not draw its letters again when nothing it shows has changed', () => {
    const screen = render(bar('A'));
    const first = mockDraws.n;
    expect(first).toBeGreaterThan(0);
    screen.rerender(bar('A'));
    expect(mockDraws.n).toBe(first);
  });

  it('still draws again when the lit letter moves', () => {
    const screen = render(bar('A'));
    const first = mockDraws.n;
    screen.rerender(bar('B'));
    expect(mockDraws.n).toBeGreaterThan(first);
  });
});
