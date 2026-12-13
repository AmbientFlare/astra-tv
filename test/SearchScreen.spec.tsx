import React from 'react';
import {Keyboard, ScrollView} from 'react-native';
import {act, fireEvent, render, waitFor} from '@testing-library/react-native';

import {SearchScreen} from '../src/screens/SearchScreen';
import {ShellContext} from '../src/navigation/AppShell';
import {FocusableItem} from '../src/components/FocusableItem';
import {searchMedia} from '../src/screens/SearchScreen/searchMedia';
import {getLatestItems} from '../src/services/jellyfin';
import {searchPeople} from '../src/services/jellyfin/search';
import type {JellyfinMediaItem} from '../src/services/jellyfin/types';
import {
  addRecentSearch,
  readRecentSearches,
  recentSearchKey,
  ServerProfile,
} from '../src/services/storage';
import AsyncStorage from '@amazon-devices/react-native-async-storage__async-storage';

jest.mock('../src/screens/SearchScreen/searchMedia', () => ({
  searchMedia: jest.fn(),
}));
jest.mock('../src/services/jellyfin/search', () => ({
  searchPeople: jest.fn(),
  searchChannels: jest.fn(),
}));
jest.mock('../src/services/jellyfin', () => ({
  ...jest.requireActual('../src/services/jellyfin'),
  getLatestItems: jest.fn(),
}));

const profile: ServerProfile = {
  accessToken: 'token-123',
  id: 'server:user',
  lastUsed: 1,
  name: 'Test Server',
  serverType: 'jellyfin',
  serverUrl: 'https://media.example.com',
  userId: 'user-1',
};
const key = recentSearchKey(profile);

const item = (
  id: string,
  type: string,
  extra: Partial<JellyfinMediaItem> = {},
): JellyfinMediaItem => ({id, name: `Sample ${id}`, type, ...extra});

// Typing goes through the system keyboard: Select on the box opens it,
// and what it types lands in the term.
const typeTerm = (screen: ReturnType<typeof render>, term: string) => {
  if (!screen.queryByTestId('search-input')) {
    fireEvent.press(screen.getByTestId('search-box'));
  }
  fireEvent.changeText(screen.getByTestId('search-input'), term);
};

const settle = async () => {
  await act(async () => {
    for (let turn = 0; turn < 10; turn += 1) {
      await Promise.resolve();
    }
  });
};

const open = async (
  props: Partial<React.ComponentProps<typeof SearchScreen>> = {},
) => {
  const onSelectItem = jest.fn();
  const screen = render(
    <SearchScreen
      onSelectItem={onSelectItem}
      serverProfile={profile}
      {...props}
    />,
  );
  await settle();
  return {screen, onSelectItem};
};

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  (getLatestItems as jest.Mock).mockResolvedValue([]);
  (searchMedia as jest.Mock).mockResolvedValue([]);
  (searchPeople as jest.Mock).mockResolvedValue([]);
});

describe('SearchScreen', () => {
  it('before typing shows recent searches and recently added', async () => {
    await addRecentSearch(key, 'harbor');
    (getLatestItems as jest.Mock).mockImplementation(
      async (_url, _token, _user, types: string) =>
        types === 'Movie' ? [item('m1', 'Movie')] : [item('s1', 'Series')],
    );
    const {screen} = await open();

    expect(screen.getByText('Recent searches')).toBeTruthy();
    expect(screen.getByTestId('search-recent-harbor')).toBeTruthy();
    expect(screen.getByText('Clear recent')).toBeTruthy();
    expect(screen.getByText('Recently added')).toBeTruthy();
    expect(screen.getByTestId('search-card-m1')).toBeTruthy();
    expect(screen.getByTestId('search-card-s1')).toBeTruthy();
  });

  it('Clear recent empties the list', async () => {
    await addRecentSearch(key, 'harbor');
    const {screen} = await open();

    fireEvent.press(screen.getByTestId('search-recent-clear'));
    await settle();

    expect(screen.queryByTestId('search-recent-harbor')).toBeNull();
    expect(await readRecentSearches(key)).toEqual([]);
  });

  it('selecting a recent search runs it and moves it to the top', async () => {
    await addRecentSearch(key, 'harbor');
    await addRecentSearch(key, 'lantern');
    const {screen} = await open();

    fireEvent.press(screen.getByTestId('search-recent-harbor'));
    await waitFor(() =>
      expect(searchMedia).toHaveBeenCalledWith(
        expect.anything(),
        'harbor',
        expect.anything(),
        expect.anything(),
      ),
    );

    expect(screen.getByTestId('search-term').props.children).toBe('harbor');
    await waitFor(async () =>
      expect(await readRecentSearches(key)).toEqual(['harbor', 'lantern']),
    );
  });

  it('results show a row per category with counts', async () => {
    (searchMedia as jest.Mock).mockResolvedValue([
      item('m1', 'Movie'),
      item('m2', 'Movie'),
      item('e1', 'Episode', {seriesName: 'Sample Show'}),
      item('o1', 'Video', {runTimeTicks: 27000000000}),
      item('o2', 'Trailer'),
    ]);
    (searchPeople as jest.Mock).mockResolvedValue([
      {id: 'p1', name: 'Ada Example'},
    ]);
    const {screen} = await open();

    typeTerm(screen, 'SA');
    await waitFor(() => expect(screen.getByText('Movies 2')).toBeTruthy());

    expect(screen.getByText('Episodes 1')).toBeTruthy();
    expect(screen.getByText('People 1')).toBeTruthy();
    expect(screen.getByText('Other videos 2')).toBeTruthy();
    expect(screen.getByTestId('search-card-m1')).toBeTruthy();
    // Other row caption: the length when known, else the type.
    expect(screen.getByText('45m')).toBeTruthy();
    expect(screen.getByText('Trailer')).toBeTruthy();
    // People as round photos, with initials when there is none.
    expect(screen.getByTestId('search-person-initials-p1').props.children).toBe(
      'AE',
    );
  });

  // The device does not scroll the pane after focus, so a row below the
  // screen would be unreachable.
  it('brings a lower row to the top when one of its cards takes focus', async () => {
    (searchMedia as jest.Mock).mockResolvedValue([item('m1', 'Movie')]);
    (searchPeople as jest.Mock).mockResolvedValue([
      {id: 'p1', name: 'Ada Example'},
    ]);
    const {screen} = await open();
    typeTerm(screen, 'SA');
    await waitFor(() => expect(screen.getByText('People 1')).toBeTruthy());
    const scroll = screen
      .UNSAFE_getAllByType(ScrollView)
      .find((node) => node.props.testID === 'search-results')!.instance as {
      scrollTo: jest.Mock;
    };
    scroll.scrollTo = jest.fn();
    const layoutOf = (y: number, height: number) => ({
      nativeEvent: {layout: {x: 0, y, width: 600, height}},
    });
    fireEvent(
      screen.getByTestId('search-results'),
      'onLayout',
      layoutOf(0, 540),
    );
    fireEvent(
      screen.getByTestId('search-row-people'),
      'onLayout',
      layoutOf(600, 180),
    );

    fireEvent(screen.getByTestId('search-person-p1'), 'onFocusChange', {
      nativeEvent: {focused: true},
    });

    expect(scroll.scrollTo).toHaveBeenCalledWith({y: 584, animated: true});
  });

  // Down from the last row stays in the results.
  it('Down from the last row stays in the results', async () => {
    (searchMedia as jest.Mock).mockResolvedValue([item('m1', 'Movie')]);
    const {screen} = await open();
    typeTerm(screen, 'SA');
    await waitFor(() => expect(screen.getByText('Movies 1')).toBeTruthy());

    expect(screen.getByTestId('search-results-guide').props.trapFocusDown).toBe(
      true,
    );
  });

  // Like Moonfin and Jellyfin's own apps: no on-screen letters, the page
  // is results; the box opens the system keyboard.
  it('has no letter grid, only a search box over the results', async () => {
    const {screen} = await open();
    expect(screen.queryByTestId('search-grid')).toBeNull();
    expect(screen.queryByTestId(/^search-key-/)).toBeNull();
    expect(screen.getByTestId('search-box')).toBeTruthy();
  });

  // Up from the results must not land on a text field and pop the keyboard
  // open (the device ignores focusable on a text input), so the field is
  // only there once the box is pressed.
  // Right from the menu goes to the box, not to whatever row sits level
  // with the menu item.
  it('coming in from the menu lands on the search box', async () => {
    let comeBack: (() => void) | undefined;
    const shell = {
      focusRail: jest.fn(),
      registerContentReturn: jest.fn((fn: () => void) => {
        comeBack = fn;
        return () => {};
      }),
    };
    const screen = render(
      <ShellContext.Provider value={shell}>
        <SearchScreen onSelectItem={jest.fn()} serverProfile={profile} />
      </ShellContext.Provider>,
    );
    await settle();
    const box = {requestTVFocus: jest.fn()};
    screen
      .UNSAFE_getAllByType(FocusableItem)
      .find(
        (node) => node.props.testID === 'search-box',
      )!.props.focusRef.current = box;

    comeBack?.();

    expect(box.requestTVFocus).toHaveBeenCalled();
  });

  // Nothing sits to the right of the box, and the device would otherwise
  // drop Right into the row below.
  it('Right and Up from the search box stay on it', async () => {
    const {screen} = await open();
    const guide = screen.getByTestId('search-box-guide');
    expect(guide.props.trapFocusRight).toBe(true);
    expect(guide.props.trapFocusUp).toBe(true);
  });

  it('the keyboard field is only there once the box is pressed', async () => {
    const {screen} = await open();
    expect(screen.queryByTestId('search-input')).toBeNull();

    fireEvent.press(screen.getByTestId('search-box'));

    expect(screen.getByTestId('search-input')).toBeTruthy();
  });

  it('what the keyboard types shows in the box', async () => {
    const {screen} = await open();
    typeTerm(screen, 'harbor');
    expect(screen.getByTestId('search-term').props.children).toBe('harbor');
  });

  it('the keyboard field goes away when it loses focus', async () => {
    const {screen} = await open();
    fireEvent.press(screen.getByTestId('search-box'));

    fireEvent(screen.getByTestId('search-input'), 'blur');

    expect(screen.queryByTestId('search-input')).toBeNull();
  });

  // Back on the system keyboard closes it without blurring the field.
  it('the keyboard field goes away when the system keyboard hides', async () => {
    const handlers: Record<string, () => void> = {};
    const spy = jest
      .spyOn(Keyboard, 'addListener')
      .mockImplementation((event: any, handler: any) => {
        handlers[event] = handler;
        return {remove: jest.fn()} as any;
      });
    const {screen} = await open();
    fireEvent.press(screen.getByTestId('search-box'));

    act(() => handlers.keyboardDidHide?.());

    expect(screen.queryByTestId('search-input')).toBeNull();
    spy.mockRestore();
  });

  it('no results shows the no-results line', async () => {
    const {screen} = await open();

    typeTerm(screen, 'QZ');
    await waitFor(() =>
      expect(screen.getByText('No results for “QZ”')).toBeTruthy(),
    );
  });

  it('failed search shows Retry and typing still works', async () => {
    (searchMedia as jest.Mock).mockRejectedValue(new Error('offline'));
    (searchPeople as jest.Mock).mockRejectedValue(new Error('offline'));
    const {screen} = await open();

    typeTerm(screen, 'AB');
    await waitFor(() =>
      expect(screen.getByText('Search failed.')).toBeTruthy(),
    );
    expect(screen.getByText('Retry')).toBeTruthy();

    typeTerm(screen, 'ABC');
    expect(screen.getByTestId('search-term').props.children).toBe('ABC');

    (searchMedia as jest.Mock).mockResolvedValue([item('m1', 'Movie')]);
    (searchPeople as jest.Mock).mockResolvedValue([]);
    fireEvent.press(screen.getByTestId('search-retry'));
    await waitFor(() => expect(screen.getByText('Movies 1')).toBeTruthy());
    expect(screen.queryByText('Search failed.')).toBeNull();
  });

  it('a slower older search never replaces a newer one', async () => {
    const pending: Record<string, (items: JellyfinMediaItem[]) => void> = {};
    (searchMedia as jest.Mock).mockImplementation(
      (_session, term: string) =>
        new Promise<JellyfinMediaItem[]>((resolve) => {
          pending[term] = resolve;
        }),
    );
    const {screen} = await open();

    typeTerm(screen, 'AB');
    await waitFor(() => expect(pending.AB).toBeDefined());
    typeTerm(screen, 'ABC');
    await waitFor(() => expect(pending.ABC).toBeDefined());

    await act(async () => {
      pending.ABC([item('new1', 'Movie')]);
    });
    await act(async () => {
      pending.AB([item('old1', 'Movie'), item('old2', 'Movie')]);
    });
    await settle();

    expect(screen.getByTestId('search-card-new1')).toBeTruthy();
    expect(screen.queryByTestId('search-card-old1')).toBeNull();
    expect(screen.getByText('Movies 1')).toBeTruthy();
  });

  it('no Back button and no mic button', async () => {
    const {screen} = await open({onBack: jest.fn()});

    expect(screen.queryByTestId('search-back-button')).toBeNull();
    expect(screen.queryByText('Back')).toBeNull();
    expect(screen.queryByLabelText(/mic|voice/i)).toBeNull();
    expect(screen.queryByTestId('search-mic-button')).toBeNull();
  });

  it('submitting on the keyboard and selecting a result save the term', async () => {
    (searchMedia as jest.Mock).mockResolvedValue([item('m1', 'Movie')]);
    const {screen, onSelectItem} = await open();

    typeTerm(screen, 'SA');
    await waitFor(() =>
      expect(screen.getByTestId('search-card-m1')).toBeTruthy(),
    );
    fireEvent(screen.getByTestId('search-input'), 'submitEditing');
    expect(screen.queryByTestId('search-input')).toBeNull();
    await waitFor(async () =>
      expect(await readRecentSearches(key)).toEqual(['SA']),
    );

    await AsyncStorage.clear();
    fireEvent.press(screen.getByTestId('search-card-m1'));
    await waitFor(async () =>
      expect(await readRecentSearches(key)).toEqual(['SA']),
    );
    expect(onSelectItem).toHaveBeenCalledWith(
      expect.objectContaining({id: 'm1'}),
    );
  });

  it('holding a movie opens the poster pop-up', async () => {
    (searchMedia as jest.Mock).mockResolvedValue([item('m1', 'Movie')]);
    (searchPeople as jest.Mock).mockResolvedValue([
      {id: 'p1', name: 'Ada Example'},
    ]);
    const {screen} = await open();

    typeTerm(screen, 'SA');
    await waitFor(() =>
      expect(screen.getByTestId('search-card-m1')).toBeTruthy(),
    );
    expect(screen.queryByTestId('poster-menu-card')).toBeNull();

    await act(async () => {
      fireEvent(screen.getByTestId('search-card-m1'), 'longPress', {
        nativeEvent: {reason: 'hold'},
      });
    });
    await waitFor(() =>
      expect(screen.getByTestId('poster-menu-card')).toBeTruthy(),
    );
  });
});
