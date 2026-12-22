/**
 * Searching and filtering by genre inside an open library (#50).
 *
 * Both are server-side: the grid pages through a library too big to hold, so
 * a filter has to go into the request, not run over the items on screen.
 * These tests drive the pills and panels the way the remote does and check
 * what the grid then asks the server for.
 */
import 'react-native';
import {act, fireEvent, render} from '@testing-library/react-native';
import React from 'react';

import {
  LibraryScreen,
  librarySearchTerm,
  resetLibrarySessions,
} from '../src/screens/LibraryScreen';
import {
  getItemsPage,
  getLibraryFilterValues,
  getLibraryGenres,
  JellyfinMediaItem,
} from '../src/services/jellyfin';
import {ServerProfile} from '../src/services/storage';

jest.mock('@amazon-devices/react-native-kepler', () => {
  const MockReact = require('react');
  const {TextInput, View} = require('react-native');

  return {
    TextInput: MockReact.forwardRef(
      (props: Record<string, unknown>, ref: unknown) =>
        MockReact.createElement(TextInput, {...props, ref}),
    ),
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
  getItemsPage: jest.fn(),
  getItemDetails: jest.fn(async () => ({})),
  getLibraryGenres: jest.fn(),
  getLibraryFilterValues: jest.fn(),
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

const movie = (name: string) =>
  ({id: name.toLowerCase(), name, type: 'Movie'} as JellyfinMediaItem);

const mockedPage = getItemsPage as jest.MockedFunction<typeof getItemsPage>;
const mockedGenres = getLibraryGenres as jest.MockedFunction<
  typeof getLibraryGenres
>;

const mockedValues = getLibraryFilterValues as jest.MockedFunction<
  typeof getLibraryFilterValues
>;

const settle = async () => {
  await act(async () => {
    for (let turn = 0; turn < 8; turn += 1) {
      await Promise.resolve();
    }
  });
};

const wait = async (ms: number) => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
  await settle();
};

/**
 * The navigator owns menuVisible; this stands in for it so opening a panel
 * from a pill and closing it with a pick behave as they do in the app.
 */
const Harness = () => {
  const [menuVisible, setMenuVisible] = React.useState(false);
  return (
    <LibraryScreen
      libraryId="library-1"
      libraryName="Movies"
      libraryType="movies"
      menuVisible={menuVisible}
      onMenuVisibleChange={setMenuVisible}
      serverProfile={profile}
    />
  );
};

const lastRequest = () =>
  mockedPage.mock.calls[mockedPage.mock.calls.length - 1][4] ?? {};

beforeEach(() => {
  jest.clearAllMocks();
  resetLibrarySessions();
  mockedPage.mockImplementation(async (_url, _token, _library, _user, opts) => {
    const all = [movie('Dune'), movie('Heat'), movie('Western Star')];
    const term = opts?.searchTerm?.toLowerCase();
    const items = term
      ? all.filter((item) => item.name.toLowerCase().includes(term))
      : opts?.genreIds?.length
      ? all.slice(2)
      : all;
    return {items, totalRecordCount: items.length};
  });
  mockedGenres.mockResolvedValue([
    {id: 'g-horror', name: 'Horror'},
    {id: 'g-western', name: 'Western'},
  ]);
  mockedValues.mockResolvedValue({ratings: ['PG'], decades: [1990]});
});

describe('librarySearchTerm', () => {
  it('ignores a single letter and surrounding spaces', () => {
    expect(librarySearchTerm('')).toBe('');
    expect(librarySearchTerm(' d ')).toBe('');
    expect(librarySearchTerm('  du ')).toBe('du');
  });
});

/** Opens a pill's panel, and waits out the pause before the grid reloads. */
const openFilter = async (screen: ReturnType<typeof render>) => {
  fireEvent.press(screen.getByTestId('library-filter-button'));
  await settle();
};

describe('LibraryScreen search and filters', () => {
  it('applies 4K/HDR on the server and remembers the poster/backdrop view per library', async () => {
    const first = render(<Harness />);
    await settle();
    await openFilter(first);
    fireEvent.press(first.getByTestId('filter-row-quality'));
    fireEvent.press(first.getByTestId('filter-option-4k'));
    await wait(400);
    expect(lastRequest().is4K).toBe(true);

    fireEvent.press(first.getByTestId('library-sort-button'));
    fireEvent.press(first.getByTestId('view-backdrops'));
    first.unmount();
    const restored = render(<Harness />);
    await settle();
    fireEvent.press(restored.getByTestId('library-sort-button'));
    expect(
      restored.getByTestId('view-backdrops').props.accessibilityState,
    ).toMatchObject({checked: true});
  });

  it('loads count boundaries on demand and jumps the A–Z bar to that offset', async () => {
    const titles = Array.from({length: 50}, (_, index) =>
      movie(`Title ${index}`),
    );
    mockedPage.mockImplementation(
      async (_url, _token, _library, _user, options) => {
        if (options?.nameLessThan) {
          return {
            items: [],
            totalRecordCount:
              options.nameLessThan === 'Z'
                ? 49
                : {A: 3, B: 3, C: 10}[options.nameLessThan] ?? 49,
          };
        }
        if (options?.startIndex === 49)
          return {items: [movie('Z Sample')], totalRecordCount: 50};
        return {items: titles.slice(0, 10), totalRecordCount: 50};
      },
    );
    const screen = render(<Harness />);
    await settle();

    expect(mockedPage).toHaveBeenCalledTimes(1);
    fireEvent.press(screen.getByTestId('library-alpha-Z'));
    await settle();

    expect(lastRequest()).toMatchObject({
      startIndex: 49,
      limit: 100,
      sortBy: 'name',
    });
    expect(screen.getByText('50 / 50')).toBeTruthy();
    expect(screen.getByTestId('media-card-Z Sample')).toBeTruthy();
  });

  it('starts unfiltered', async () => {
    const screen = render(<Harness />);
    await settle();

    expect(lastRequest().searchTerm).toBe('');
    expect(lastRequest().genreIds).toBeUndefined();
    expect(screen.getByText('Filter')).toBeTruthy();
    expect(screen.getByText('Sort · Name ↑')).toBeTruthy();
  });

  it('searches the library after a typing pause', async () => {
    const screen = render(<Harness />);
    await settle();

    fireEvent.press(screen.getByTestId('library-search-button'));
    fireEvent.changeText(screen.getByTestId('library-search-input'), 'dun');
    await wait(500);

    expect(lastRequest()).toMatchObject({searchTerm: 'dun', startIndex: 0});
    expect(screen.getByTestId('media-card-Dune')).toBeTruthy();
    expect(screen.queryByTestId('media-card-Heat')).toBeNull();
  });

  it('clearing the search shows the whole library again', async () => {
    const screen = render(<Harness />);
    await settle();

    fireEvent.press(screen.getByTestId('library-search-button'));
    fireEvent.changeText(screen.getByTestId('library-search-input'), 'dun');
    await wait(500);
    fireEvent.press(screen.getByTestId('library-search-clear'));
    await settle();

    expect(lastRequest().searchTerm).toBe('');
    expect(screen.getByTestId('media-card-Heat')).toBeTruthy();
  });

  it('filters by a genre picked from the library', async () => {
    const screen = render(<Harness />);
    await settle();

    await openFilter(screen);

    expect(mockedGenres).toHaveBeenCalledWith(
      profile.serverUrl,
      profile.accessToken,
      'library-1',
      profile.userId,
      'Movie',
    );

    fireEvent.press(screen.getByTestId('filter-row-genres'));
    fireEvent.press(screen.getByTestId('filter-option-g-western'));
    await wait(400);

    expect(lastRequest().genreIds).toEqual(['g-western']);
    expect(screen.getByText('Filter 1')).toBeTruthy();

    fireEvent.press(screen.getByTestId('filter-option-g-western'));
    await wait(400);

    expect(lastRequest().genreIds).toBeUndefined();
    // Asked for once and kept for the life of the screen.
    expect(mockedGenres).toHaveBeenCalledTimes(1);
  });

  it('says nothing matches rather than that the library is empty', async () => {
    const screen = render(<Harness />);
    await settle();

    fireEvent.press(screen.getByTestId('library-search-button'));
    fireEvent.changeText(screen.getByTestId('library-search-input'), 'zzz');
    await wait(500);

    expect(screen.getByText('Nothing in this library matches.')).toBeTruthy();
  });

  it('asks for the genres again at the next open when they could not be loaded', async () => {
    mockedGenres.mockRejectedValueOnce(new Error('offline'));
    const screen = render(<Harness />);
    await settle();

    await openFilter(screen);
    expect(screen.queryByTestId('filter-row-genres')).toBeNull();

    fireEvent.press(screen.getByTestId('library-sort-button'));
    fireEvent.press(screen.getByTestId('library-filter-button'));
    await settle();
    expect(screen.getByTestId('filter-row-genres')).toBeTruthy();
  });

  it('keeps the search and genre when the library is reopened', async () => {
    const first = render(<Harness />);
    await settle();
    await openFilter(first);
    fireEvent.press(first.getByTestId('filter-row-genres'));
    fireEvent.press(first.getByTestId('filter-option-g-western'));
    await wait(400);
    first.unmount();

    const second = render(<Harness />);
    await settle();

    expect(second.getByText('Filter 1')).toBeTruthy();
    expect(lastRequest().genreIds).toEqual(['g-western']);
  });
});
