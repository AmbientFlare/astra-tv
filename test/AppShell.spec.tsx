import React, {useContext, useEffect} from 'react';
import {Text} from 'react-native';
import {act, fireEvent, render} from '@testing-library/react-native';
import {AppShell, ShellContext} from '../src/navigation/AppShell';
import {railCommands} from '@astra/home-native';
import type {RailItem} from '../src/navigation/railItems';

const items: RailItem[] = [
  {id: 'profile', label: 'Invented Person', icon: 'profile', group: 'main'},
  {id: 'home', label: 'Home', icon: 'home', group: 'main'},
  {id: 'search', label: 'Search', icon: 'search', group: 'main'},
  {id: 'libraries', label: 'Libraries', icon: 'libraries', group: 'main'},
  {id: 'lib:1', label: 'Invented Library', group: 'main', parent: 'libraries'},
  {id: 'settings', label: 'Settings', icon: 'settings', group: 'bottom'},
];

const Content = ({onReturn}: {onReturn: () => void}) => {
  const shell = useContext(ShellContext);
  useEffect(() => shell.registerContentReturn(onReturn), [onReturn, shell]);
  return <Text>{`content ${Object.keys(shell).sort().join(',')}`}</Text>;
};

const renderShell = (onSelect = jest.fn(), onReturn = jest.fn()) =>
  render(
    <AppShell
      items={items}
      activeId="home"
      accent="#7B61FF"
      profileName="Invented Person"
      onSelect={onSelect}>
      <Content onReturn={onReturn} />
    </AppShell>,
  );

describe('AppShell', () => {
  it('draws the rail and no top bar', () => {
    const screen = renderShell();
    expect(screen.getByTestId('native-host')).toBeTruthy();
    expect(screen.queryByTestId('top-bar')).toBeNull();
    expect(screen.queryByTestId('top-tab-home')).toBeNull();
    expect(
      screen.getByText('content focusRail,registerContentReturn'),
    ).toBeTruthy();
  });

  it('floats the rail icons 10 dp inside the TV edge margin, clear of the very edge', () => {
    const screen = renderShell();
    const left = (testID: string) =>
      Object.assign({}, ...[screen.getByTestId(testID).props.style].flat())
        .left;
    // The safe margin is 24 dp; the icons sit 10 dp into it, never at 0.
    expect(left('rail-slot')).toBe(14);
    expect(left('rail-edge')).toBe(14);
  });

  it('sends focus that leaves the content on the left into the rail', () => {
    // Search, Library, Live TV and Music have no column-1 key handling of
    // their own; a Left off their left edge lands on this target instead.
    const focus = jest
      .spyOn(railCommands, 'focus')
      .mockImplementation(() => {});
    const screen = renderShell();
    fireEvent(screen.getByTestId('rail-edge'), 'onFocus');
    expect(focus).toHaveBeenCalledTimes(1);
    focus.mockRestore();
  });

  it('hands focus back to the content when the rail exits', () => {
    const onReturn = jest.fn();
    const screen = renderShell(jest.fn(), onReturn);
    act(() => {
      fireEvent(screen.getByTestId('native-host'), 'onExit', {
        nativeEvent: {reason: 'right'},
      });
    });
    expect(onReturn).toHaveBeenCalledTimes(1);
  });

  it('gives the rail the Libraries fold-out with its children', () => {
    const native = renderShell().getByTestId('native-host');
    const rows = String(native.props.items).split('\n');
    expect(rows.map((row) => row.split('\t')[0])).toEqual([
      'profile',
      'home',
      'search',
      'libraries',
      'lib:1',
      'settings',
    ]);
    expect(rows[4].split('\t').slice(2)).toEqual(['', 'main', 'libraries']);
    expect(native.props.foldOpen).toBe(false);
  });

  it('keeps the fold-out state for the session', () => {
    const first = renderShell();
    fireEvent(first.getByTestId('native-host'), 'onFoldChange', {
      nativeEvent: {open: true},
    });
    expect(first.getByTestId('native-host').props.foldOpen).toBe(true);
    first.unmount();
    // A new shell (another route) opens with the fold-out as it was left.
    const second = renderShell();
    expect(second.getByTestId('native-host').props.foldOpen).toBe(true);
    fireEvent(second.getByTestId('native-host'), 'onFoldChange', {
      nativeEvent: {open: false},
    });
    expect(second.getByTestId('native-host').props.foldOpen).toBe(false);
  });

  it('shows the clock while the rail is open and refreshes it', () => {
    jest.useFakeTimers();
    try {
      jest.setSystemTime(new Date(2026, 0, 1, 9, 41));
      const screen = renderShell();
      const host = () => screen.getByTestId('native-host');
      act(() => {
        fireEvent(host(), 'onExpandedChange', {nativeEvent: {expanded: true}});
      });
      const shown = host().props.clockText;
      expect(shown).toMatch(/9:41/);
      act(() => {
        jest.setSystemTime(new Date(2026, 0, 1, 9, 42));
        jest.advanceTimersByTime(15000);
      });
      expect(host().props.clockText).toMatch(/9:42/);
    } finally {
      jest.useRealTimers();
    }
  });

  it('passes a rail selection through', () => {
    const onSelect = jest.fn();
    const screen = renderShell(onSelect);
    fireEvent(screen.getByTestId('native-host'), 'onSelect', {
      nativeEvent: {id: 'lib:1'},
    });
    expect(onSelect).toHaveBeenCalledWith('lib:1');
  });

  it('returns focus to content when selecting the active destination', () => {
    const onSelect = jest.fn();
    const onReturn = jest.fn();
    const screen = renderShell(onSelect, onReturn);
    fireEvent(screen.getByTestId('native-host'), 'onSelect', {
      nativeEvent: {id: 'home'},
    });
    expect(onSelect).toHaveBeenCalledWith('home');
    expect(onReturn).toHaveBeenCalledTimes(1);
  });

  it('handles app-level Back while the native rail is open', () => {
    const onReturn = jest.fn();
    const registerBack = jest.fn(() => jest.fn());
    const close = jest
      .spyOn(railCommands, 'close')
      .mockImplementation(() => undefined);
    try {
      const screen = render(
        <AppShell
          items={items}
          activeId="home"
          accent="#7B61FF"
          profileName="Invented Person"
          onSelect={jest.fn()}
          registerBack={registerBack}>
          <Content onReturn={onReturn} />
        </AppShell>,
      );
      const handleBack = (
        registerBack.mock.calls as unknown as Array<[() => boolean]>
      )[0][0];
      fireEvent(screen.getByTestId('native-host'), 'onExpandedChange', {
        nativeEvent: {expanded: true},
      });
      act(() => expect(handleBack()).toBe(true));
      expect(close).toHaveBeenCalledTimes(1);
      expect(onReturn).toHaveBeenCalledTimes(1);
    } finally {
      close.mockRestore();
    }
  });
});
