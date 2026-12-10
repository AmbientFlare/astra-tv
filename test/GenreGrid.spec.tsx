/**
 * A genre's grid: the ordinary library grid over every visible movie and show
 * library, filtered to the genre. Names are invented.
 */
import 'react-native';
import {act, fireEvent, render} from '@testing-library/react-native';
import React from 'react';

import {
  LibraryScreen,
  resetLibrarySessions,
} from '../src/screens/LibraryScreen';
import {genreLibraryEntry} from '../src/screens/GenresScreen/genreData';
import {
  getItemsPage,
  getLibraryFilterValues,
  getLibraryGenres,
  JellyfinLibrary,
  JellyfinMediaItem,
} from '../src/services/jellyfin';
import type {ServerProfile} from '../src/services/storage';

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

jest.mock('../src/services/jellyfin', () => ({
  ...jest.requireActual('../src/services/jellyfin'),
  getItemsPage: jest.fn(),
  getItemDetails: jest.fn(async () => ({})),
  getLibraryGenres: jest.fn(async () => []),
  getLibraryFilterValues: jest.fn(async () => ({ratings: [], decades: []})),
}));

const mockedPage = getItemsPage as jest.MockedFunction<typeof getItemsPage>;
const mockedGenres = getLibraryGenres as jest.MockedFunction<
  typeof getLibraryGenres
>;
const mockedValues = getLibraryFilterValues as jest.MockedFunction<
  typeof getLibraryFilterValues
>;

const profile: ServerProfile = {
  accessToken: 'token-1',
  id: 'server:user',
  lastUsed: 1,
  name: 'Sample Server',
  serverType: 'jellyfin',
  serverUrl: 'http://media.invalid',
  userId: 'user-1',
};

const libraries: JellyfinLibrary[] = [
  {id: 'lib-a', name: 'Sample Films', type: 'movies'},
  {id: 'lib-b', name: 'Sample Shows', type: 'tvshows'},
  {id: 'lib-hidden', name: 'Hidden Films', type: 'movies'},
];

const genre = {
  name: 'Invented Genre',
  ids: ['g1'],
  count: 3,
  parentIds: ['lib-a', 'lib-b'],
};

const settle = async () => {
  await act(async () => {
    for (let turn = 0; turn < 12; turn += 1) {
      await Promise.resolve();
    }
  });
};

const Harness = ({
  hidden,
  menuOpen = false,
}: {
  hidden: string[];
  menuOpen?: boolean;
}) => {
  const [menuVisible, setMenuVisible] = React.useState(menuOpen);
  const entry = genreLibraryEntry(genre);
  return (
    <LibraryScreen
      scope={entry.library}
      initialFilters={entry.initialFilters}
      libraries={libraries}
      hiddenLibraryIds={hidden}
      menuVisible={menuVisible}
      onMenuVisibleChange={setMenuVisible}
      serverProfile={profile}
    />
  );
};

const movie = (over: Partial<JellyfinMediaItem>): JellyfinMediaItem => ({
  id: 'm1',
  name: 'Sample Movie',
  type: 'Movie',
  productionYear: 2001,
  ...over,
});

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  resetLibrarySessions();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('a genre grid', () => {
  it('asks only the visible libraries, for movies and shows in the genre', async () => {
    mockedPage.mockResolvedValue({items: [], totalRecordCount: 0});
    render(<Harness hidden={['lib-hidden']} />);
    await settle();
    expect(mockedPage).toHaveBeenCalled();
    for (const [, , parentId, , options] of mockedPage.mock.calls) {
      expect(['lib-a', 'lib-b']).toContain(parentId);
      expect(options).toMatchObject({
        genreIds: ['g1'],
        includeItemTypes: 'Movie,Series',
        recursive: true,
      });
    }
  });

  it('shows a title copied in from another server once', async () => {
    mockedPage.mockResolvedValue({
      items: [
        movie({id: 'm1'}),
        movie({id: 'm1-remote', locationType: 'Remote'}),
        movie({id: 'm2', name: 'Other Sample Movie'}),
      ],
      totalRecordCount: 3,
    });
    const screen = render(<Harness hidden={[]} />);
    await settle();
    expect(screen.getAllByTestId('media-card-Sample Movie')).toHaveLength(1);
    expect(screen.getAllByTestId('media-card-Other Sample Movie')).toHaveLength(
      1,
    );
  });

  it("offers no hidden library's genres, ratings or decades in its filter", async () => {
    mockedPage.mockResolvedValue({items: [], totalRecordCount: 0});
    mockedGenres.mockImplementation(async (_url, _token, parentId) =>
      parentId === 'lib-a'
        ? [{id: 'g1', name: 'Invented Genre'}]
        : [
            {id: 'g1', name: 'Invented Genre'},
            {id: 'g0', name: 'Alpha Genre'},
          ],
    );
    mockedValues.mockImplementation(async (_url, _token, _user, parentId) =>
      parentId === 'lib-a'
        ? {ratings: ['PG'], decades: [1990]}
        : {ratings: ['PG', 'R'], decades: [2000, 1990]},
    );
    const screen = render(<Harness hidden={['lib-hidden']} menuOpen />);
    await settle();
    expect(mockedGenres.mock.calls.map((call) => call[2]).sort()).toEqual([
      'lib-a',
      'lib-b',
    ]);
    expect(mockedValues.mock.calls.map((call) => call[3]).sort()).toEqual([
      'lib-a',
      'lib-b',
    ]);
    // One entry per genre, and the grid's own genre ticked.
    await act(async () =>
      fireEvent.press(screen.getByTestId('filter-row-genres')),
    );
    expect(screen.getByTestId('filter-option-g0')).toBeTruthy();
    expect(screen.getAllByTestId('filter-option-g1')).toHaveLength(1);
    expect(
      screen.getByTestId('filter-option-g1').props.accessibilityState,
    ).toEqual({checked: true});
  });
});
