import {librarySessions} from '../src/screens/LibraryScreen/librarySessions';
/**
 * Backing out of an item must land on the card it was opened from.
 *
 * The navigation stack renders only the current route, so opening an item
 * unmounts LibraryScreen and takes every piece of its state with it. These
 * tests drive that same unmount/remount cycle and assert what the user sees
 * on the way back: the same grid, no spinner, the same card focused and
 * counted, and a scroll position far enough down the list to show it.
 */
import 'react-native';
import {FlatList} from 'react-native';
import {act, fireEvent, render} from '@testing-library/react-native';
import React from 'react';

import {
  LIBRARY_RESTORE_LIMIT,
  LibraryScreen,
  resetLibrarySessions,
} from '../src/screens/LibraryScreen';
import {
  getItemDetails,
  getItemsPage,
  getItems,
  JellyfinMediaItem,
} from '../src/services/jellyfin';
import {trimMemory} from '../src/services/memoryTrim';
import {ServerProfile} from '../src/services/storage';

jest.mock('@amazon-devices/react-native-kepler', () => {
  const MockReact = require('react');
  const {View} = require('react-native');

  return {
    TVFocusGuideView: (props: Record<string, unknown>) =>
      MockReact.createElement(View, props),
    useTVEventHandler: () => undefined,
    useKeplerBackHandler: () => ({
      addEventListener: () => ({remove: jest.fn()}),
    }),
  };
});

jest.mock('../src/components/FocusableItem', () => {
  const MockReact = require('react');
  const {View} = require('react-native');

  return {
    FocusableItem: ({
      children,
      focusedStyle: _focusedStyle,
      ...props
    }: Record<string, unknown>) =>
      MockReact.createElement(View, props, children),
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
  getItems: jest.fn(async () => []),
  // Pages whatever the getItems mock holds, the way the server pages a
  // library, so a test sets its data once through getItems.
  getItemsPage: jest.fn(async (...args: any[]) => {
    const all = await jest
      .requireMock('../src/services/jellyfin')
      .getItems(...args);
    const start = args[4]?.startIndex ?? 0;
    return {
      items: all.slice(start, start + (args[4]?.limit ?? all.length)),
      totalRecordCount: all.length,
    };
  }),
  getItemDetails: jest.fn(async () => ({})),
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

/** Enough rows that the remembered card is nowhere near the first window. */
const library = Array.from(
  {length: 60},
  (_, index) =>
    ({
      id: `movie-${index}`,
      name: `Movie ${index}`,
      type: 'Movie',
    } as JellyfinMediaItem),
);

const mockedItems = getItems as jest.MockedFunction<typeof getItems>;

const settle = async () => {
  await act(async () => {
    for (let turn = 0; turn < 8; turn += 1) {
      await Promise.resolve();
    }
  });
};

const renderLibrary = (serverProfile = profile) =>
  render(
    <LibraryScreen
      libraryId="library-1"
      libraryName="Movies"
      libraryType="movies"
      menuVisible={false}
      onMenuVisibleChange={() => undefined}
      serverProfile={serverProfile}
    />,
  );

beforeEach(() => {
  jest.clearAllMocks();
  resetLibrarySessions();
  mockedItems.mockResolvedValue(library);
  (getItemDetails as jest.Mock).mockResolvedValue({});
});

/**
 * Focus a card the way MediaCard's onFocus does, then wait out the 150ms
 * focus debounce. Real timers rather than fake ones: the screen interleaves
 * timers with promise chains, and faking only half of that pair deadlocks
 * the render tree's cleanup.
 */
const focusCard = async (screen: ReturnType<typeof render>, index: number) => {
  const grid = screen.UNSAFE_getByType(FlatList);
  const rendered = grid.props.renderItem({
    item: grid.props.data[index],
    index,
  });
  await act(async () => {
    rendered.props.children.props.onFocus();
    await new Promise((resolve) => setTimeout(resolve, 220));
  });
  await settle();
};

describe('LibraryScreen session restore', () => {
  it('comes back to the card the user left, without a spinner', async () => {
    const first = renderLibrary();
    await settle();
    await focusCard(first, 27);

    expect(first.getByText('28 / 60')).toBeTruthy();
    first.unmount();

    const second = renderLibrary();

    // Before any request resolves: the grid is already drawn and the count
    // already reads the remembered card, so there is nothing to wait behind.
    expect(second.queryByText('Loading items...')).toBeNull();
    expect(second.getByText('28 / 60')).toBeTruthy();
  });

  it('keeps the same library id isolated across account and server profiles', async () => {
    const first = renderLibrary();
    await settle();
    await focusCard(first, 27);
    first.unmount();

    const otherProfiles: ServerProfile[] = [
      {...profile, userId: 'user-2'},
      {...profile, serverUrl: 'https://other.example.com'},
      {...profile, id: 'different-profile'},
    ];
    for (const otherProfile of otherProfiles) {
      const other = renderLibrary(otherProfile);
      expect(other.queryByText('28 / 60')).toBeNull();
      await settle();
      expect(other.getByText('1 / 60')).toBeTruthy();
      other.unmount();
    }

    const returned = renderLibrary();
    expect(returned.getByText('28 / 60')).toBeTruthy();
  });

  it('hands first focus to the remembered card rather than the first one', async () => {
    const first = renderLibrary();
    await settle();
    await focusCard(first, 27);
    first.unmount();

    const second = renderLibrary();
    await settle();

    const grid = second.UNSAFE_getByType(FlatList);
    const renderedCard = grid.props.renderItem({
      item: grid.props.data[27],
      index: 27,
    });
    expect(renderedCard.props.children.props.preferredFocus).toBe(true);
  });

  it('refreshes behind the restored grid and keeps the position', async () => {
    const first = renderLibrary();
    await settle();
    await focusCard(first, 27);
    first.unmount();

    const second = renderLibrary();
    await settle();

    expect(mockedItems).toHaveBeenCalledTimes(2);
    expect(second.getByText('28 / 60')).toBeTruthy();
  });

  it('leaves the remembered grid up when the refresh fails', async () => {
    const first = renderLibrary();
    await settle();
    await focusCard(first, 27);
    first.unmount();

    mockedItems.mockRejectedValueOnce(new Error('server unreachable'));
    const second = renderLibrary();
    await settle();

    expect(second.queryByText('server unreachable')).toBeNull();
    expect(second.getByText('28 / 60')).toBeTruthy();
  });

  it('clamps to the last card when the library shrank while away', async () => {
    const first = renderLibrary();
    await settle();
    await focusCard(first, 27);
    first.unmount();

    mockedItems.mockResolvedValue(library.slice(0, 10));
    const second = renderLibrary();
    await settle();

    expect(second.getByText('10 / 10')).toBeTruthy();
  });

  it('fits its poster columns and restores to the focused card', async () => {
    const first = renderLibrary();
    await settle();
    await focusCard(first, 27);
    first.unmount();

    const second = renderLibrary();
    await settle();

    const grid = second.UNSAFE_getByType(FlatList);
    expect(grid.props.numColumns).toBe(6);
    expect(grid.props.initialScrollIndex).toBe(27);
  });

  it('starts at the top for a library it has never seen', async () => {
    const screen = renderLibrary();

    expect(screen.getByText('Loading items...')).toBeTruthy();
    await settle();
    expect(screen.getByText('1 / 60')).toBeTruthy();
  });
});

describe('LibraryScreen memory trim', () => {
  const detailCalls = () =>
    (getItemDetails as jest.Mock).mock.calls.map((call) => call[3]);

  it('drops neighbour details in the background but keeps the focused one', async () => {
    const screen = renderLibrary();
    await settle();
    await focusCard(screen, 27);
    expect(detailCalls()).toEqual(
      expect.arrayContaining(['movie-27', 'movie-28']),
    );
    (getItemDetails as jest.Mock).mockClear();

    await act(async () => trimMemory('background'));
    await focusCard(screen, 28);

    // movie-28 was fetched before the trim and is fetched again; the focused
    // card, movie-27, was kept and is not.
    expect(detailCalls()).toContain('movie-28');
    expect(detailCalls()).not.toContain('movie-27');
    expect(screen.getByText('29 / 60')).toBeTruthy();
  });

  it('keeps a remembered grid through a background trim', async () => {
    const first = renderLibrary();
    await settle();
    await focusCard(first, 27);
    first.unmount();

    trimMemory('background');
    const second = renderLibrary();

    expect(second.queryByText('Loading items...')).toBeNull();
    expect(second.getByText('28 / 60')).toBeTruthy();
  });

  it('forgets remembered grids on a memory warning', async () => {
    const first = renderLibrary();
    await settle();
    await focusCard(first, 27);
    first.unmount();

    trimMemory('critical');
    const second = renderLibrary();

    expect(second.getByText('Loading items...')).toBeTruthy();
    await settle();
    expect(second.getByText('1 / 60')).toBeTruthy();
  });
});

describe('LibraryScreen paging', () => {
  /**
   * Focus a card that may sit outside FlatList's rendered window, through the
   * same onFocus the grid gives the card it renders there.
   */
  const focusAt = async (screen: ReturnType<typeof render>, index: number) => {
    const grid = screen.UNSAFE_getByType(FlatList);
    const card = grid.props.renderItem({item: grid.props.data[index], index});
    await act(async () => {
      card.props.children.props.onFocus();
      await new Promise((resolve) => setTimeout(resolve, 220));
    });
    await settle();
  };
  const big = Array.from(
    {length: 250},
    (_, index) =>
      ({
        id: `movie-${index}`,
        name: `Movie ${index}`,
        type: 'Movie',
      } as JellyfinMediaItem),
  );
  const pages = () => getItemsPage as jest.Mock;

  beforeEach(() => {
    mockedItems.mockResolvedValue(big);
  });

  it('loads the first page only, but counts the whole library', async () => {
    const screen = renderLibrary();
    await settle();

    expect(pages()).toHaveBeenCalledTimes(1);
    expect(pages().mock.calls[0][4]).toMatchObject({startIndex: 0, limit: 100});
    expect(screen.UNSAFE_getByType(FlatList).props.data).toHaveLength(100);
    expect(screen.getByText('1 / 250')).toBeTruthy();
  });

  it('fetches the next page as focus nears the end of what is loaded', async () => {
    const screen = renderLibrary();
    await settle();

    await focusAt(screen, 30);
    expect(pages()).toHaveBeenCalledTimes(1);

    await focusAt(screen, 95);
    expect(pages()).toHaveBeenCalledTimes(2);
    expect(pages().mock.calls[1][4]).toMatchObject({
      startIndex: 100,
      limit: 100,
    });
    expect(screen.UNSAFE_getByType(FlatList).props.data).toHaveLength(200);
    expect(screen.getByText('96 / 250')).toBeTruthy();
  });

  it('drops a page that lands after the sort changed', async () => {
    const screen = renderLibrary();
    await settle();

    let releasePage!: () => void;
    pages().mockImplementationOnce(
      (...args: any[]) =>
        new Promise((resolve) => {
          releasePage = () =>
            resolve({
              items: big.slice(args[4].startIndex, args[4].startIndex + 100),
              totalRecordCount: 250,
            });
        }),
    );
    await focusAt(screen, 95);

    fireEvent.press(screen.getByTestId('library-sort-button'));
    screen.rerender(
      <LibraryScreen
        libraryId="library-1"
        libraryName="Movies"
        libraryType="movies"
        menuVisible
        onMenuVisibleChange={() => undefined}
        serverProfile={profile}
      />,
    );
    fireEvent.press(screen.getByTestId('sort-dateAdded'));
    // The grid reloads once the sort has stopped changing.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 400));
    });
    await settle();
    await act(async () => releasePage());
    await settle();

    // The reload replaced the list; the stale second page was not appended.
    expect(screen.UNSAFE_getByType(FlatList).props.data).toHaveLength(100);
  });

  it('refreshes a restored grid as far as the remembered card', async () => {
    const first = renderLibrary();
    await settle();
    await focusAt(first, 95);
    await focusAt(first, 150);
    first.unmount();
    pages().mockClear();

    const second = renderLibrary();
    await settle();

    expect(pages().mock.calls[0][4]).toMatchObject({startIndex: 0, limit: 151});
    expect(second.getByText('151 / 250')).toBeTruthy();
  });
});

/**
 * A library whose films sit in plain subfolders has only folders at its top
 * level. Searching just that level showed 3 of a reader's 140 movies.
 */
describe('which items a library grid asks for', () => {
  it('searches every folder of a movie library for its movies', async () => {
    renderLibrary();
    await settle();

    expect((getItemsPage as jest.Mock).mock.calls[0][4]).toMatchObject({
      includeItemTypes: 'Movie',
      recursive: true,
    });
  });

  it('keeps an unrecognised view to its top level, unfiltered', async () => {
    render(
      <LibraryScreen
        libraryId="library-2"
        libraryName="Home videos"
        libraryType="homevideos"
        menuVisible={false}
        onMenuVisibleChange={() => undefined}
        serverProfile={profile}
      />,
    );
    await settle();

    expect((getItemsPage as jest.Mock).mock.calls[0][4]).toMatchObject({
      includeItemTypes: null,
      recursive: false,
    });
  });
});

/**
 * A remembered card deep in a big library must not cost a request for every
 * page above it: that single response is the multi-megabyte parse the paging
 * was introduced to avoid, and on a 1 GB stick a dozen such grids kept in
 * the background are what gets the app killed.
 */
describe('LibraryScreen deep restore', () => {
  const huge = Array.from(
    {length: 700},
    (_, index) =>
      ({
        id: `movie-${index}`,
        name: `Movie ${index}`,
        type: 'Movie',
      } as JellyfinMediaItem),
  );
  const pages = () => getItemsPage as jest.Mock;
  const focusAt = async (screen: ReturnType<typeof render>, index: number) => {
    const grid = screen.UNSAFE_getByType(FlatList);
    const card = grid.props.renderItem({item: grid.props.data[index], index});
    await act(async () => {
      card.props.children.props.onFocus();
      await new Promise((resolve) => setTimeout(resolve, 220));
    });
    await settle();
  };
  /** Pages the grid down to a card past the restore bound. */
  const scrollDeep = async (screen: ReturnType<typeof render>) => {
    for (let edge = 95; edge < 500; edge += 100) {
      await focusAt(screen, edge);
    }
    await focusAt(screen, 550);
    expect(screen.UNSAFE_getByType(FlatList).props.data).toHaveLength(600);
    expect(screen.getByText('551 / 700')).toBeTruthy();
  };

  beforeEach(() => {
    mockedItems.mockResolvedValue(huge);
  });

  it('refreshes only the first page behind a card past the bound, and keeps the place', async () => {
    const first = renderLibrary();
    await settle();
    await scrollDeep(first);
    first.unmount();
    pages().mockClear();

    const second = renderLibrary();
    await settle();

    expect(pages()).toHaveBeenCalledTimes(1);
    expect(pages().mock.calls[0][4]).toMatchObject({startIndex: 0, limit: 100});
    expect(second.UNSAFE_getByType(FlatList).props.data).toHaveLength(600);
    expect(second.getByText('551 / 700')).toBeTruthy();
  }, 20_000);

  it('cuts a remembered grid to the bound in the background', async () => {
    const first = renderLibrary();
    await settle();
    await scrollDeep(first);
    first.unmount();
    pages().mockClear();

    trimMemory('background');
    const second = renderLibrary();
    await settle();

    const kept = second.UNSAFE_getByType(FlatList).props.data;
    expect(kept).toHaveLength(LIBRARY_RESTORE_LIMIT);
    expect(second.getByText(`${LIBRARY_RESTORE_LIMIT} / 700`)).toBeTruthy();
    expect(pages().mock.calls[0][4]).toMatchObject({
      startIndex: 0,
      limit: LIBRARY_RESTORE_LIMIT,
    });
  }, 20_000);

  it('continues at the retained offset if the restore refresh fails', async () => {
    const first = renderLibrary();
    await settle();
    await scrollDeep(first);
    first.unmount();
    const [deep] = librarySessions.values();
    const cursors = {movies: {next: 600, total: 700}};
    librarySessions.set('deep-split', {...deep, cursors});
    librarySessions.set('short-split', {
      ...deep,
      items: deep.items.slice(0, 100),
      cursors: {movies: {next: 100, total: 700}},
      nextPageStartIndex: 100,
    });
    trimMemory('background');
    expect(librarySessions.has('deep-split')).toBe(false);
    expect(librarySessions.get('short-split')?.cursors?.movies.next).toBe(100);

    pages().mockRejectedValueOnce(new Error('server unreachable'));
    const second = renderLibrary();
    await settle();
    expect(second.UNSAFE_getByType(FlatList).props.data).toHaveLength(
      LIBRARY_RESTORE_LIMIT,
    );

    pages().mockClear();
    await focusAt(second, LIBRARY_RESTORE_LIMIT - 1);

    expect(pages().mock.calls[0][4]).toMatchObject({
      startIndex: LIBRARY_RESTORE_LIMIT,
      limit: 100,
    });
  }, 20_000);

});
