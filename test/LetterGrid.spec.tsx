import React from 'react';
import {fireEvent, render} from '@testing-library/react-native';

import {LetterGrid} from '../src/screens/SearchScreen/LetterGrid';

jest.mock('@amazon-devices/react-native-kepler', () => {
  const MockReact = require('react');
  const {View} = require('react-native');
  return {
    TVFocusGuideView: (props: Record<string, unknown>) =>
      MockReact.createElement(View, props),
  };
});

const setup = () => {
  const props = {onKey: jest.fn(), onKeyboard: jest.fn(), onDone: jest.fn()};
  const screen = render(<LetterGrid {...props} />);
  return {...props, ...screen};
};

describe('LetterGrid', () => {
  it('renders 36 character keys in rows of 6', () => {
    const {getByTestId, getAllByTestId} = setup();
    expect(getAllByTestId(/^search-key-[A-Z0-9]$/)).toHaveLength(36);
    const rows = getByTestId('search-grid').children.filter(
      (child: any) =>
        typeof child !== 'string' &&
        child.props.testID?.startsWith('search-row-'),
    );
    expect(rows).toHaveLength(7);
    expect(getAllByTestId(/^search-key-/)).toHaveLength(41);
  });

  it('pressing B calls onKey with B', () => {
    const {getByTestId, onKey} = setup();
    fireEvent.press(getByTestId('search-key-B'));
    expect(onKey).toHaveBeenCalledWith('B');
  });

  it('sends space, backspace and clear through onKey', () => {
    const {getByTestId, onKey} = setup();
    fireEvent.press(getByTestId('search-key-space'));
    fireEvent.press(getByTestId('search-key-backspace'));
    fireEvent.press(getByTestId('search-key-clear'));
    expect(onKey.mock.calls.map((c) => c[0])).toEqual([
      'space',
      'backspace',
      'clear',
    ]);
  });

  it('keyboard key calls onKeyboard', () => {
    const {getByTestId, onKeyboard} = setup();
    fireEvent.press(getByTestId('search-key-keyboard'));
    expect(onKeyboard).toHaveBeenCalledTimes(1);
  });

  it('Done calls onDone', () => {
    const {getByTestId, onDone} = setup();
    fireEvent.press(getByTestId('search-key-done'));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('has no mic key', () => {
    const {queryByTestId, queryByText} = setup();
    expect(queryByTestId('search-key-mic')).toBeNull();
    expect(queryByText('🎤')).toBeNull();
  });
});
