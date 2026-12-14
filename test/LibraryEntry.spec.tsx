/**
 * The ways into a Library view other than its menu item: a See all tile or
 * the menu's Favorites, each with its own sort and filters, and the
 * cross-library view that keeps hidden libraries out.
 */
import 'react-native';
import {render, waitFor} from '@testing-library/react-native';
import React from 'react';

import {
  EMPTY_FILTERS,
  initialLibraryState,
  pageAcrossLibraries,
  sessionKey,
} from '../src/screens/LibraryScreen/libraryQuery';
import {
  LibraryScreen,
  resetLibrarySessions,
} from '../src/screens/LibraryScreen';
import {favoritesScope} from '../src/screens/HomeScreen/rowStrip';
import {getItemsPage} from '../src/services/jellyfin';
import type {
  JellyfinLibrary,
  JellyfinMediaItem,
} from '../src/services/jellyfin';
import {ServerProfile} from '../src/services/storage';

jest.mock('@amazon-devices/react-native-kepler', () => {
  const MockReact = require('react');
  const {View} = require('react-native');
  return {
    TVFocusGuideView: (props: Record<string, unknown>) =>
      MockReact.createElement(View, props),
    useTVEventHandler: () => undefined,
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
  getItemsPage: jest.fn(async () => ({items: [], totalRecordCount: 0})),
  getItemDetails: jest.fn(async () => ({})),
}));

const profile: ServerProfile = {
  id: 'sample-profile',
  name: 'Sample Server',
  serverType: 'jellyfin',
  serverUrl: 'https://example.test',
  userId: 'sample-user',
  accessToken: 'sample-token',
  lastUsed: 0,
};

const libraries: JellyfinLibrary[] = [
  {id: 'L1', name: 'Films', type: 'movies'},
  {id: 'L2', name: 'Private', type: 'movies'},
  {id: 'L3', name: 'Shows', type: 'tvshows'},
];

const restored = {
  sortBy: 'name' as const,
  sortDescending: false,
  filters: {...EMPTY_FILTERS, watched: 'unwatched' as const},
};

describe('initialLibraryState', () => {
  it('lets the entry point choose the sort for this visit', () => {
    expect(
      initialLibraryState(restored, {by: 'dateAdded', descending: true}),
    ).toMatchObject({sortBy: 'dateAdded', sortDescending: true});
  });

  it('keeps the remembered state when the entry point sets nothing', () => {
    expect(initialLibraryState(restored)).toEqual(restored);
  });

  it('starts from name ascending with no filters when nothing is remembered', () => {
    expect(initialLibraryState(undefined)).toEqual({
      sortBy: 'name',
      sortDescending: false,
      filters: EMPTY_FILTERS,
    });
  });

  it('turns favorites on and keeps the remembered unwatched filter', () => {
    expect(
      initialLibraryState(restored, undefined, {favorites: true}),
    ).toMatchObject({
      filters: {favorites: true, watched: 'unwatched'},
    });
  });
});

describe('sessionKey', () => {
  it('keeps libraries and cross-library views apart', () => {
    const keys = [
      sessionKey('L1'),
      sessionKey(undefined, {kind: 'all', itemTypes: ['Movie'], title: 'A'}),
      sessionKey(undefined, {kind: 'all', itemTypes: ['Series'], title: 'B'}),
    ];
    expect(new Set(keys).size).toBe(3);
    expect(sessionKey(undefined, favoritesScope())).toBe(
      sessionKey(undefined, favoritesScope()),
    );
  });
});

const item = (id: string, name = id): JellyfinMediaItem => ({
  id,
  name,
  type: 'Movie',
});

describe('pageAcrossLibraries', () => {
  const pages: Record<string, JellyfinMediaItem[]> = {
    A: [item('a1', 'Alpha'), item('a2', 'Delta')],
    B: Array.from({length: 6}, (_, i) => item(`b${i}`, `B${i}`)),
  };
  const fetch = jest.fn(
    async (parentId: string, startIndex: number, limit: number) => ({
      items: pages[parentId].slice(startIndex, startIndex + limit),
      totalRecordCount: pages[parentId].length,
    }),
  );

  beforeEach(() => fetch.mockClear());

  it('fills a page from the libraries that still have items', async () => {
    const first = await pageAcrossLibraries(['A', 'B'], fetch, null, 4);
    expect(first.page.items).toHaveLength(4);
    expect(first.page.totalRecordCount).toBe(8);
    const second = await pageAcrossLibraries(
      ['A', 'B'],
      fetch,
      first.cursors,
      4,
    );
    const ids = [...first.page.items, ...second.page.items].map(({id}) => id);
    expect(new Set(ids).size).toBe(8);
    expect(ids).toHaveLength(8);
  });

  it('orders a page with the given comparison', async () => {
    const {page} = await pageAcrossLibraries(
      ['A', 'B'],
      fetch,
      null,
      4,
      (x, y) => x.name.localeCompare(y.name),
    );
    expect(page.items.map(({name}) => name)).toEqual([
      'Alpha',
      'B0',
      'B1',
      'Delta',
    ]);
  });
});

describe('a cross-library view', () => {
  beforeEach(() => {
    resetLibrarySessions();
    jest.mocked(getItemsPage).mockClear();
  });

  const renderScope = (hiddenLibraryIds: string[]) =>
    render(
      <LibraryScreen
        scope={favoritesScope()}
        libraries={libraries}
        hiddenLibraryIds={hiddenLibraryIds}
        initialSort={{by: 'name', descending: false}}
        initialFilters={{favorites: true}}
        menuVisible={false}
        onMenuVisibleChange={() => undefined}
        serverProfile={profile}
      />,
    );

  it('asks only the visible libraries for favorite movies and shows', async () => {
    renderScope(['L2']);
    await waitFor(() => expect(getItemsPage).toHaveBeenCalledTimes(2));
    const calls = jest.mocked(getItemsPage).mock.calls;
    expect(calls.map((call) => call[2])).toEqual(['L1', 'L3']);
    for (const call of calls) {
      expect(call[4]).toMatchObject({
        includeItemTypes: 'Movie,Series',
        filters: ['IsFavorite'],
        sortBy: 'name',
        sortDescending: false,
      });
    }
  });

  it('makes one request with no library when nothing is hidden', async () => {
    const screen = renderScope([]);
    await waitFor(() => expect(getItemsPage).toHaveBeenCalledTimes(1));
    expect(jest.mocked(getItemsPage).mock.calls[0][2]).toBe('');
    expect(jest.mocked(getItemsPage).mock.calls[0][4]).toMatchObject({
      includeItemTypes: 'Movie,Series',
      filters: ['IsFavorite'],
    });
    // The favorites filter is already on when the view opens.
    expect(screen.getByText('Filter 1')).toBeTruthy();
  });
});

describe('the launch splash signal', () => {
  beforeEach(() => resetLibrarySessions());

  it('releases the splash when the first page fails', async () => {
    jest.mocked(getItemsPage).mockRejectedValueOnce(new Error('offline'));
    const onReady = jest.fn();
    render(
      <LibraryScreen
        libraryId="L1"
        libraryName="Movies"
        menuVisible={false}
        onMenuVisibleChange={() => undefined}
        onReady={onReady}
        serverProfile={profile}
      />,
    );
    await waitFor(() => expect(onReady).toHaveBeenCalledTimes(1));
  });

  it('reports once, after the first page has loaded', async () => {
    let release!: (page: {items: never[]; totalRecordCount: number}) => void;
    jest.mocked(getItemsPage).mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    const onReady = jest.fn();
    const screen = render(
      <LibraryScreen
        libraryId="L1"
        libraryName="Movies"
        menuVisible={false}
        onMenuVisibleChange={() => undefined}
        onReady={onReady}
        serverProfile={profile}
      />,
    );
    await waitFor(() => expect(getItemsPage).toHaveBeenCalled());
    expect(onReady).not.toHaveBeenCalled();
    release({items: [], totalRecordCount: 0});
    await waitFor(() => expect(onReady).toHaveBeenCalledTimes(1));
    screen.rerender(
      <LibraryScreen
        libraryId="L1"
        libraryName="Movies"
        menuVisible={false}
        onMenuVisibleChange={() => undefined}
        onReady={onReady}
        serverProfile={profile}
      />,
    );
    expect(onReady).toHaveBeenCalledTimes(1);
  });
});
