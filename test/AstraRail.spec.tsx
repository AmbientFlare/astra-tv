import React, {createRef} from 'react';
import {StyleSheet} from 'react-native';
import {act, fireEvent, render} from '@testing-library/react-native';
import {
  AstraRail,
  RAIL_COLLAPSED,
  RAIL_EXPANDED,
  railCommands,
} from '@astra/home-native';
import type {AstraRailHandle, RailItemLike} from '@astra/home-native';

const items: RailItemLike[] = [
  {id: 'profile', label: 'Invented Person', icon: 'profile', group: 'main'},
  {id: 'home', label: 'Home', icon: 'home', group: 'main'},
  {id: 'libraries', label: 'Libraries', icon: 'libraries', group: 'main'},
  {
    id: 'lib:1',
    label: 'Invented\tLibrary',
    group: 'main',
    parent: 'libraries',
  },
  {id: 'settings', label: 'Settings', icon: 'settings', group: 'bottom'},
];

const handlers = () => ({
  onSelect: jest.fn(),
  onExit: jest.fn(),
  onExpandedChange: jest.fn(),
  onFoldChange: jest.fn(),
});

const renderRail = (h = handlers(), ref?: React.Ref<AstraRailHandle>) =>
  render(
    <AstraRail
      ref={ref}
      items={items}
      activeId="home"
      accent="#7B61FF"
      clockText="9:41 PM"
      foldOpen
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
    // Icons 56 dp wide at the edge, an 8 dp gap; the panel opens to 228 dp.
    expect(RAIL_COLLAPSED).toBe(64);
    expect(RAIL_EXPANDED).toBe(228);
  });

  it("starts a fold-out library at the panel's left edge and wraps a long name to two lines", () => {
    const fs = jest.requireActual('fs');
    const path = jest.requireActual('path');
    const source: string = fs.readFileSync(
      path.join(
        __dirname,
        '../packages/astra-home-native/kepler/rail/AstraRailViewManager.cpp',
      ),
      'utf8',
    );
    const constant = (name: string) =>
      Number(source.match(new RegExp(`${name} = ([0-9.]+)f?;`))?.[1]);
    // Past the highlight's inset, under the icons rather than beside them.
    expect(constant('kChildX')).toBe(16);
    expect(constant('kChildLines')).toBe(2);
    // Rows tall enough for two lines: a long name scrolls the list rather
    // than shrinking every row down to one line.
    expect(constant('kTallRow')).toBeGreaterThanOrEqual(
      constant('kChildLines') * constant('kChildFont') * 1.3,
    );
    expect(source).toMatch(/wraps \? kTallRow : kMinRow/);
  });

  it('draws the clock large, bold and in full white so it reads from the couch', () => {
    const fs = jest.requireActual('fs');
    const path = jest.requireActual('path');
    const source: string = fs.readFileSync(
      path.join(
        __dirname,
        '../packages/astra-home-native/kepler/rail/AstraRailViewManager.cpp',
      ),
      'utf8',
    );
    const constant = (name: string) =>
      Number(source.match(new RegExp(`${name} = ([0-9.]+)f?;`))?.[1]);
    expect(constant('kClockFont')).toBeGreaterThanOrEqual(26);
    expect(constant('kClockRow')).toBeGreaterThanOrEqual(
      constant('kClockFont') * 1.3 + 10,
    );
    expect(source).toMatch(
      /text\(s\.clockText, kClockFont \* k, kWhite,\s*width, 1, FontWeight::BOLD\)/,
    );
  });

  it('serialises the items to the native prop in order', () => {
    const props = renderRail().getByTestId('native-host').props;
    expect(props.items.split('\n')).toEqual([
      'profile\tInvented Person\tprofile\tmain\t',
      'home\tHome\thome\tmain\t',
      'libraries\tLibraries\tlibraries\tmain\t',
      // A child: no icon, and the fold-out it sits under.
      'lib:1\tInvented Library\t\tmain\tlibraries',
      'settings\tSettings\tsettings\tbottom\t',
    ]);
    expect(props.clockText).toBe('9:41 PM');
    expect(props.foldOpen).toBe(true);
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
    fireEvent(host, 'onFoldChange', {nativeEvent: {open: false}});
    expect(h.onSelect).toHaveBeenCalledWith('lib:1');
    expect(h.onExit.mock.calls).toEqual([['right'], ['back']]);
    expect(h.onExpandedChange).toHaveBeenCalledWith(true);
    expect(h.onFoldChange).toHaveBeenCalledWith(false);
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
