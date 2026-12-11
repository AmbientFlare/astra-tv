/**
 * The library's layout: a poster grid with Search, Filter and Sort pills at
 * the top right and nothing else in the way. These tests drive it the way the
 * remote does and check what is on screen.
 */
import {genreScope} from '../src/screens/GenresScreen/genreData';
import 'react-native';
import {FlatList, StyleSheet, View} from 'react-native';
import {act, fireEvent, render} from '@testing-library/react-native';
import React from 'react';

import {
  LibraryScreen,
  resetLibrarySessions,
} from '../src/screens/LibraryScreen';
import {
  getItemDetails,
  getItemsPage,
  JellyfinMediaItem,
} from '../src/services/jellyfin';
import {ShellContext} from '../src/navigation/AppShell';
import {ServerProfile} from '../src/services/storage';
import {PosterActionMenu} from '../src/components/posterActions/PosterActionMenu';

jest.mock('@amazon-devices/react-native-kepler', () => {
  const MockReact = require('react');
  const {TextInput, View: MockView} = require('react-native');

  return {
    TextInput: MockReact.forwardRef(
      (props: Record<string, unknown>, ref: unknown) =>
        MockReact.createElement(TextInput, {...props, ref}),
    ),
    TVFocusGuideView: (props: Record<string, unknown>) =>
      MockReact.createElement(MockView, props),
    useTVEventHandler: () => undefined,
    useKeplerBackHandler: () => ({
      addEventListener: () => ({remove: jest.fn()}),
    }),
  };
});

jest.mock('../src/components/FocusableItem', () => {
  const MockReact = require('react');
  const {View: MockView} = require('react-native');

  return {
    FocusableItem: ({
      children,
      focusedStyle: _focusedStyle,
      ...props
    }: Record<string, unknown>) =>
      MockReact.createElement(MockView, props, children),
  };
});

jest.mock('../src/services/storage', () => ({
  ...jest.requireActual('../src/services/storage'),
  getDisplayPreferences: jest.fn(async () => ({
    imageSize: 'medium',
    imageType: 'Primary',
  })),
  setDisplayPreferences: jest.fn(async () => undefined),
}));

jest.mock('../src/services/jellyfin', () => ({
  ...jest.requireActual('../src/services/jellyfin'),
  getItemsPage: jest.fn(),
  getItemDetails: jest.fn(async () => ({})),
  getLibraryGenres: jest.fn(async () => []),
  getLibraryFilterValues: jest.fn(async () => ({ratings: [], decades: []})),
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

const TOTAL = 80;
const titles = Array.from(
  {length: TOTAL},
  (_, index) =>
    ({
      id: `movie-${index}`,
      name: `Movie ${index}`,
      type: 'Movie',
    } as JellyfinMediaItem),
);

const mockedPage = getItemsPage as jest.MockedFunction<typeof getItemsPage>;

type FocusHolder = {prototype: {requestTVFocus?: () => void}};
const focusRequests: string[] = [];

beforeAll(() => {
  // The test renderer has no focus engine: record what the screen asks for.
  (View as unknown as FocusHolder).prototype.requestTVFocus = function (this: {
    props: {testID?: string};
  }) {
    focusRequests.push(this.props.testID ?? '');
  };
});
afterAll(() => {
  delete (View as unknown as FocusHolder).prototype.requestTVFocus;
});

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  resetLibrarySessions();
  focusRequests.length = 0;
  mockedPage.mockImplementation(async (_url, _token, _library, _user, opts) =>
    opts?.searchTerm === 'zzz'
      ? {items: [], totalRecordCount: 0}
      : {items: titles, totalRecordCount: TOTAL},
  );
});

afterEach(() => {
  jest.useRealTimers();
});

const settle = async () => {
  await act(async () => {
    for (let turn = 0; turn < 8; turn += 1) {
      await Promise.resolve();
    }
  });
};

const wait = async (ms: number) => {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
  await settle();
};

/** The navigator owns menuVisible; this stands in for it. */
const Harness = ({
  onPlayItem,
  scope,
}: {
  onPlayItem?: () => void;
  scope?: React.ComponentProps<typeof LibraryScreen>['scope'];
}) => {
  const [menuVisible, setMenuVisible] = React.useState(false);
  return (
    <LibraryScreen
      libraryId="library-1"
      libraryName="Movies"
      libraryType="movies"
      menuVisible={menuVisible}
      onMenuVisibleChange={setMenuVisible}
      onPlayItem={onPlayItem}
      onSelectItem={onSelect}
      scope={scope}
      serverProfile={profile}
    />
  );
};
const onSelect = jest.fn();

/** Moves focus onto a poster, as the focus engine would. */
const focusPoster = async (
  screen: ReturnType<typeof render>,
  index: number,
) => {
  const grid = screen.UNSAFE_getByType(FlatList);
  const cell = grid.props.renderItem({item: grid.props.data[index], index});
  await act(async () => {
    cell.props.children.props.onFocus();
  });
  await settle();
};

const renderLibrary = async (props: {onPlayItem?: () => void} = {}) => {
  const screen = render(<Harness {...props} />);
  await settle();
  return screen;
};

describe('LibraryScreen layout', () => {
  it('beside the rail, shows no picture behind the grid', async () => {
    const setBackdrop = jest.fn();
    const screen = render(
      <ShellContext.Provider
        value={{
          focusRail: jest.fn(),
          registerContentReturn: () => jest.fn(),
          setBackdrop,
        }}>
        <Harness />
      </ShellContext.Provider>,
    );
    await settle();
    await focusPoster(screen, 1);
    expect(setBackdrop.mock.calls.some(([url]) => url)).toBe(false);
    expect(screen.queryByTestId('backdrop-overlay')).toBeNull();
    const root = StyleSheet.flatten(
      screen.getByTestId('library-screen').props.style,
    );
    expect(root.backgroundColor).toBeDefined();
  });

  it("a genre's library shows no picture behind the grid", async () => {
    const setBackdrop = jest.fn();
    const screen = render(
      <ShellContext.Provider
        value={{
          focusRail: jest.fn(),
          registerContentReturn: () => jest.fn(),
          setBackdrop,
        }}>
        <Harness scope={genreScope('Invented Genre')} />
      </ShellContext.Provider>,
    );
    await settle();
    await focusPoster(screen, 1);
    expect(setBackdrop.mock.calls.some(([url]) => url)).toBe(false);
    expect(screen.queryByTestId('backdrop-overlay')).toBeNull();
    const root = StyleSheet.flatten(
      screen.getByTestId('library-screen').props.style,
    );
    expect(root.backgroundColor).toBeDefined();
  });

  it('shows no picture outside the shell either', async () => {
    const screen = await renderLibrary();
    await focusPoster(screen, 1);
    expect(screen.queryByTestId('backdrop-overlay')).toBeNull();
  });

  it('a title copied in from another server shows once', async () => {
    const copy = (id: string, locationType?: string) =>
      ({
        id,
        name: 'Copied Film',
        type: 'Movie',
        locationType,
        providerIds: {Tmdb: '5'},
      } as JellyfinMediaItem);
    mockedPage.mockResolvedValue({
      items: [copy('remote', 'Remote'), titles[0], copy('local')],
      totalRecordCount: 3,
    });
    const screen = await renderLibrary();
    const ids = (
      screen.UNSAFE_getByType(FlatList).props.data as Array<{
        id?: string;
      }>
    ).map((item) => item?.id);
    expect(ids).toContain('local');
    expect(ids).not.toContain('remote');
    expect(ids.filter((id) => id === titles[0].id)).toHaveLength(1);
  });

  it('no toolbar text is on screen until a pill is pressed', async () => {
    const screen = await renderLibrary();

    // No title, and none of the old toolbar's labels.
    expect(screen.queryByText('Movies')).toBeNull();
    expect(screen.queryByText('Sort by')).toBeNull();
    expect(screen.queryByText('Search')).toBeNull();
    expect(screen.queryByTestId('filter-row-watched')).toBeNull();
    expect(screen.getByText('Sort · Name ↑')).toBeTruthy();

    fireEvent.press(screen.getByTestId('library-sort-button'));
    expect(screen.getByText('Sort by')).toBeTruthy();
  });

  it('Filter pill shows the active count', async () => {
    const screen = await renderLibrary();
    expect(screen.getByText('Filter')).toBeTruthy();

    fireEvent.press(screen.getByTestId('library-filter-button'));
    fireEvent.press(screen.getByTestId('filter-favorites'));
    fireEvent.press(screen.getByTestId('filter-subtitles'));
    fireEvent.press(screen.getByTestId('filter-row-watched'));
    fireEvent.press(screen.getByTestId('filter-option-unwatched'));

    expect(screen.getByText('Filter 3')).toBeTruthy();
  });

  it('A–Z bar only with Name sort', async () => {
    const screen = await renderLibrary();
    expect(screen.getByTestId('library-alpha-bar')).toBeTruthy();

    fireEvent.press(screen.getByTestId('library-sort-button'));
    fireEvent.press(screen.getByTestId('sort-descending'));
    await wait(400);
    // Name either way round.
    expect(screen.getByTestId('library-alpha-bar')).toBeTruthy();

    fireEvent.press(screen.getByTestId('sort-dateAdded'));
    await wait(400);
    expect(screen.queryByTestId('library-alpha-bar')).toBeNull();

    fireEvent.press(screen.getByTestId('sort-name'));
    await wait(400);
    expect(screen.getByTestId('library-alpha-bar')).toBeTruthy();

    // A search lists matches, not the library in order.
    fireEvent.press(screen.getByTestId('library-search-button'));
    fireEvent.changeText(screen.getByTestId('library-search-input'), 'mov');
    await wait(500);
    expect(screen.queryByTestId('library-alpha-bar')).toBeNull();
  });

  it('keeps the A–Z column’s room when the bar is hidden, so posters never resize', async () => {
    // Cards resized under the device's grid left stale copies drawn over
    // the new ones; the grid keeps one width whatever the bar does.
    const screen = await renderLibrary();
    const width = () =>
      StyleSheet.flatten(screen.getByTestId('library-alpha-column').props.style)
        .width;
    const shown = width();

    fireEvent.press(screen.getByTestId('library-sort-button'));
    fireEvent.press(screen.getByTestId('sort-dateAdded'));
    await wait(400);
    expect(screen.queryByTestId('library-alpha-bar')).toBeNull();
    expect(width()).toBe(shown);
  });

  it('count shows position of the focused poster', async () => {
    const screen = await renderLibrary();
    expect(screen.getByTestId('library-count').props.children).toBe(
      `1 / ${TOTAL}`,
    );

    await focusPoster(screen, 2);

    expect(screen.getByText(`3 / ${TOTAL}`)).toBeTruthy();
  });

  it('empty result shows the message and Clear all', async () => {
    const screen = await renderLibrary();

    fireEvent.press(screen.getByTestId('library-search-button'));
    fireEvent.changeText(screen.getByTestId('library-search-input'), 'zzz');
    await wait(500);

    expect(screen.getByText('Nothing in this library matches.')).toBeTruthy();
    fireEvent.press(screen.getByTestId('library-clear-all'));
    await wait(400);

    const last = mockedPage.mock.calls[mockedPage.mock.calls.length - 1][4];
    expect(last?.searchTerm).toBe('');
    expect(screen.getByTestId('media-card-Movie 0')).toBeTruthy();
  });

  it('switching sort away from Name while on the A–Z bar moves focus to the first poster', async () => {
    const screen = await renderLibrary();
    fireEvent.press(screen.getByTestId('library-sort-button'));
    // Focus is on the bar when the sort changes under it.
    fireEvent(screen.getByTestId('library-alpha-C'), 'focus');
    focusRequests.length = 0;
    fireEvent.press(screen.getByTestId('sort-dateAdded'));
    // The reload follows the pause; the focus move follows the reload.
    await wait(400);
    await wait(300);

    expect(screen.queryByTestId('library-alpha-bar')).toBeNull();
    expect(focusRequests).toContain('media-card-Movie 0');
  });

  it('hold on a poster opens the pop-up and does not open the item', async () => {
    const onPlayItem = jest.fn();
    const screen = await renderLibrary({onPlayItem});

    fireEvent(screen.getByTestId('media-card-Movie 0'), 'longPress', {
      nativeEvent: {reason: 'hold'},
    });

    expect(await screen.findByTestId('poster-action-menu')).toBeTruthy();
    expect(onSelect).not.toHaveBeenCalled();
    expect(onPlayItem).not.toHaveBeenCalled();
  });

  it("the pop-up's Details keeps the page order, as a press on the poster does", async () => {
    jest
      .mocked(getItemDetails)
      .mockImplementation(async (_url, _token, _user, id) =>
        titles.find((title) => title.id === id)!,
      );
    const screen = await renderLibrary();
    await focusPoster(screen, 1);

    fireEvent(screen.getByTestId('media-card-Movie 1'), 'longPress', {
      nativeEvent: {reason: 'hold'},
    });
    await screen.findByTestId('poster-action-menu');
    await act(async () => {
      screen.UNSAFE_getByType(PosterActionMenu).props.onSelect('details');
    });
    await settle();

    expect(onSelect).toHaveBeenCalledTimes(1);
    const [opened, order] = onSelect.mock.calls[0];
    expect(opened.id).toBe('movie-1');
    expect(order?.ids?.slice(0, 2)).toEqual(['movie-1', 'movie-2']);
    expect(order?.source).toBeDefined();
    jest.mocked(getItemDetails).mockImplementation(async () => ({} as never));
  });
});
