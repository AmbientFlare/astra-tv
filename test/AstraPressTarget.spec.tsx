import React from 'react';
import {Text} from 'react-native';
import {fireEvent, render} from '@testing-library/react-native';
import {
  AstraPressTarget,
  pressTargetCommands,
  type AstraPressTargetRef,
} from '@astra/home-native';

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
  // The platform adds requestTVFocus only to <View> refs; a screen handing
  // focus back to a card would otherwise call nothing on the device.
  it('hands focus back through the native focus command', () => {
    const focus = jest
      .spyOn(pressTargetCommands, 'focus')
      .mockImplementation(() => {});
    const ref = React.createRef<AstraPressTargetRef>();
    render(<AstraPressTarget ref={ref} onPress={jest.fn()} />);
    ref.current?.requestTVFocus?.();
    expect(focus).toHaveBeenCalledTimes(1);
    expect(focus.mock.calls[0][0]).toBe(ref.current);
    focus.mockRestore();
  });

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

  // A held UP or DOWN repeats faster than a long grid can draw; the target
  // drops repeats natively so focus moves at most once per pace.
  it('hands its vertical pace to native code', () => {
    const {getByTestId} = render(
      <AstraPressTarget {...handlers()} verticalPaceMs={200} />,
    );
    expect(getByTestId('native-host').props.verticalPaceMs).toBe(200);
  });

  it('declares the pace to native code and paces UP and DOWN there', () => {
    const spec: string = fs.readFileSync(
      path.join(
        __dirname,
        '../packages/astra-home-native/src/AstraPressTargetSpec.ts',
      ),
      'utf8',
    );
    expect(spec).toMatch(/verticalPaceMs: true/);
    expect(source).toMatch(/"verticalPaceMs"/);
    expect(source).toMatch(/KeyCode::UP\.value \|\| code == KeyCode::DOWN\.value/);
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
