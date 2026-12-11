import React, {createRef} from 'react';
import {StyleSheet} from 'react-native';
import {act, fireEvent, render} from '@testing-library/react-native';
import {
  AstraRail,
  RAIL_COLLAPSED,
  RAIL_EXPANDED,
  railCommands,
} from '@astra/home-native';
import type {AstraRailHandle} from '@astra/home-native';
import type {RailItem} from '../src/navigation/railItems';

const items: RailItem[] = [
  {id: 'profile', label: 'Invented Person', icon: 'profile', group: 'main'},
  {id: 'home', label: 'Home', icon: 'home', group: 'main'},
  {id: 'lib:1', label: 'Invented\tLibrary', icon: 'movies', group: 'main'},
  {
    id: 'tailscale',
    label: 'Connected',
    icon: 'tailscale',
    group: 'bottom',
    badge: 'ok',
  },
  {id: 'settings', label: 'Settings', icon: 'settings', group: 'bottom'},
];

const handlers = () => ({
  onSelect: jest.fn(),
  onExit: jest.fn(),
  onExpandedChange: jest.fn(),
});

const renderRail = (h = handlers(), ref?: React.Ref<AstraRailHandle>) =>
  render(
    <AstraRail
      ref={ref}
      items={items}
      activeId="home"
      accent="#7B61FF"
      profile={{
        name: 'Invented Person',
        avatarUrl: 'https://x/u/1/Images/Primary',
      }}
      {...h}
    />,
  );

describe('AstraRail', () => {
  afterEach(() => jest.restoreAllMocks());

  it('is sized to read from across a room', () => {
    // An 8 dp gap, then a floating 56 dp panel that opens to 220 dp.
    expect(RAIL_COLLAPSED).toBe(64);
    expect(RAIL_EXPANDED).toBe(228);
  });

  it('serialises the items to the native prop in order', () => {
    const props = renderRail().getByTestId('native-host').props;
    expect(props.items.split('\n')).toEqual([
      'profile\tInvented Person\tprofile\tmain\t',
      'home\tHome\thome\tmain\t',
      'lib:1\tInvented Library\tmovies\tmain\t',
      'tailscale\tConnected\ttailscale\tbottom\tok',
      'settings\tSettings\tsettings\tbottom\t',
    ]);
    expect(props.activeId).toBe('home');
    expect(props.accent).toBe('#7B61FF');
    expect(props.profileName).toBe('Invented Person');
    expect(props.profileAvatarUrl).toBe('https://x/u/1/Images/Primary');
    expect(props.expandedWidth).toBe(228);
    expect(props.focusable).toBe(true);
    expect(props.accessibilityRole).toBeUndefined();
  });

  it('lays itself out as an overlay at the expanded width', () => {
    // Native draws the 30 dp panel and animates it open inside this box, so
    // opening the rail never re-lays-out the rows behind it.
    const style = StyleSheet.flatten(
      renderRail().getByTestId('native-host').props.style,
    );
    expect(style).toEqual(
      expect.objectContaining({
        position: 'absolute',
        left: 0,
        top: 0,
        bottom: 0,
        width: 228,
      }),
    );
  });

  it('passes native events to the callbacks with their arguments', () => {
    const h = handlers();
    const host = renderRail(h).getByTestId('native-host');
    fireEvent(host, 'onSelect', {nativeEvent: {id: 'lib:1'}});
    fireEvent(host, 'onExit', {nativeEvent: {reason: 'right'}});
    fireEvent(host, 'onExit', {nativeEvent: {reason: 'back'}});
    fireEvent(host, 'onExpandedChange', {nativeEvent: {expanded: true}});
    expect(h.onSelect).toHaveBeenCalledWith('lib:1');
    expect(h.onExit.mock.calls).toEqual([['right'], ['back']]);
    expect(h.onExpandedChange).toHaveBeenCalledWith(true);
  });

  it('sends the native focus command from ref.focus()', () => {
    const focus = jest.spyOn(railCommands, 'focus');
    const ref = createRef<AstraRailHandle>();
    renderRail(handlers(), ref);
    act(() => ref.current?.focus());
    expect(focus).toHaveBeenCalledTimes(1);
    expect(focus.mock.calls[0][0]).toBeTruthy();
  });
});
