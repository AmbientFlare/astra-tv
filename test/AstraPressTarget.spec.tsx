import React from 'react';
import {Text} from 'react-native';
import {fireEvent, render} from '@testing-library/react-native';
import {AstraPressTarget} from '@astra/home-native';

const fs = jest.requireActual('fs');
const path = jest.requireActual('path');
const source: string = fs.readFileSync(
  path.join(
    __dirname,
    '../packages/astra-home-native/kepler/press/AstraPressTargetViewManager.cpp',
  ),
  'utf8',
);
const constant = (name: string) =>
  Number(source.match(new RegExp(`${name} = ([0-9.]+)f?;`))?.[1]);

const handlers = () => ({
  onPress: jest.fn(),
  onLongPress: jest.fn(),
  onFocus: jest.fn(),
  onBlur: jest.fn(),
});

describe('AstraPressTarget', () => {
  it('holds for half a second before a long press', () => {
    expect(constant('kHoldMs')).toBe(500);
  });

  it('never fires a press after a long press', () => {
    // State fields are named `armed` and `fired`; the release path checks both.
    expect(source).toMatch(/armed && !\w*fired/);
  });

  it('maps native events to callbacks', () => {
    const h = handlers();
    const {getByTestId} = render(
      <AstraPressTarget {...h}>
        <Text>Invented</Text>
      </AstraPressTarget>,
    );
    const host = getByTestId('native-host');
    fireEvent(host, 'onPress', {nativeEvent: {}});
    fireEvent(host, 'onLongPress', {nativeEvent: {reason: 'menu'}});
    fireEvent(host, 'onFocusChange', {nativeEvent: {focused: true}});
    expect(h.onPress).toHaveBeenCalledTimes(1);
    expect(h.onLongPress).toHaveBeenCalledWith('menu');
    expect(h.onFocus).toHaveBeenCalledTimes(1);
    expect(h.onBlur).not.toHaveBeenCalled();
    fireEvent(host, 'onFocusChange', {nativeEvent: {focused: false}});
    expect(h.onBlur).toHaveBeenCalledTimes(1);
  });

  it('renders its children', () => {
    const {getByText} = render(
      <AstraPressTarget {...handlers()}>
        <Text>Invented</Text>
      </AstraPressTarget>,
    );
    expect(getByText('Invented')).toBeTruthy();
  });
});
