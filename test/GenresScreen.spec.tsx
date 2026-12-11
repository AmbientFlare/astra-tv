/**
 * The Genres page: one tile per genre, its name and count in the middle of
 * the picture, the focused tile's picture behind the page, and the same tile
 * focused again on the way back from a genre's grid. Names are invented.
 */
import 'react-native';
import {StyleSheet, Text} from 'react-native';
import {act, fireEvent, render} from '@testing-library/react-native';
import React from 'react';

import {GenresScreen} from '../src/screens/GenresScreen';
import {resetGenreSessions} from '../src/screens/GenresScreen/genreData';
import {ShellContext} from '../src/navigation/AppShell';
import {getItems, getVideoGenres} from '../src/services/jellyfin';
import type {ServerProfile} from '../src/services/storage';

jest.mock('../src/services/jellyfin', () => ({
  ...jest.requireActual('../src/services/jellyfin'),
  getVideoGenres: jest.fn(),
  getItems: jest.fn(async () => []),
}));

const mockedGenres = getVideoGenres as jest.MockedFunction<
  typeof getVideoGenres
>;
const mockedItems = getItems as jest.MockedFunction<typeof getItems>;

const profile: ServerProfile = {
  accessToken: 'token-1',
  id: 'server:user',
  lastUsed: 1,
  name: 'Sample Server',
  serverType: 'jellyfin',
  serverUrl: 'http://media.invalid',
  userId: 'user-1',
};

const settle = async () => {
  await act(async () => {
    for (let turn = 0; turn < 12; turn += 1) {
      await Promise.resolve();
    }
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  resetGenreSessions();
  mockedGenres.mockResolvedValue([
    {id: 'g3', name: 'Zeta Genre', count: 1},
    {
      id: 'g1',
      name: 'Invented Genre',
      count: 5,
      backdropUrl: 'http://media.invalid/Items/g1/Images/Backdrop/0?tag=a',
    },
    {id: 'g0', name: 'Empty Genre', count: 0},
    {id: 'g2', name: 'Other Genre', count: 2},
  ]);
  mockedItems.mockResolvedValue([
    {
      id: 't1',
      name: 'Sample Movie',
      type: 'Movie',
      genres: ['Other Genre', 'Zeta Genre'],
      backdropUrl: 'http://media.invalid/Items/t1/Images/Backdrop/0?tag=b',
    },
  ]);
});

const onSelectGenre = jest.fn();

const renderPage = async (setBackdrop?: jest.Mock) => {
  const page = (
    <GenresScreen
      libraries={[]}
      hiddenLibraryIds={[]}
      onSelectGenre={onSelectGenre}
      serverProfile={profile}
    />
  );
  const screen = render(
    setBackdrop ? (
      <ShellContext.Provider
        value={{
          focusRail: jest.fn(),
          registerContentReturn: () => jest.fn(),
          setBackdrop,
        }}>
        {page}
      </ShellContext.Provider>
    ) : (
      page
    ),
  );
  await settle();
  return screen;
};

type Node = ReturnType<ReturnType<typeof render>['getByTestId']>;

/** Focus as the native press target reports it. */
const focus = (tile: Node) =>
  act(async () => tile.props.onFocusChange({nativeEvent: {focused: true}}));

/** The native artwork inside a tile. */
const artOf = (screen: ReturnType<typeof render>, name: string) => {
  const [art] = screen
    .getByTestId(`genre-tile-${name}`)
    .findAll((node) => node.props.dpWidth !== undefined);
  const {height} = StyleSheet.flatten(art.props.style);
  return {...art.props, width: art.props.dpWidth, height} as {
    imageUrl?: string;
    dim?: boolean;
    focused?: boolean;
    width: number;
    height: number;
  };
};

const tileNames = (screen: ReturnType<typeof render>) =>
  screen
    .getAllByTestId(/^genre-tile-/)
    .map(({props}) => String(props.testID).slice('genre-tile-'.length));

describe('GenresScreen', () => {
  it('shows one tile per genre, sorted by name, without empty genres', async () => {
    const screen = await renderPage();
    expect(tileNames(screen)).toEqual([
      'Invented Genre',
      'Other Genre',
      'Zeta Genre',
    ]);
  });

  it('centres the name and title count on the tile', async () => {
    const screen = await renderPage();
    const tile = screen.getByTestId('genre-tile-Invented Genre');
    const label = screen.getByTestId('genre-label-Invented Genre');
    expect(tile).toContainElement(label);
    const box = StyleSheet.flatten(label.props.style);
    expect(box).toMatchObject({
      alignItems: 'center',
      justifyContent: 'center',
      position: 'absolute',
    });
    const texts = screen
      .UNSAFE_getAllByType(Text)
      .filter((text) => label.findAll((node) => node === text).length > 0);
    expect(texts.map((text) => text.props.children)).toEqual([
      'Invented Genre',
      '5 titles',
    ]);
    for (const text of texts) {
      expect(StyleSheet.flatten(text.props.style).textAlign).toBe('center');
    }
  });

  it("draws the genre's own picture, else one from a title in it, darkened", async () => {
    const screen = await renderPage();
    const art = (name: string) => artOf(screen, name);
    expect(art('Invented Genre').imageUrl).toContain('/Items/g1/');
    expect(art('Other Genre').imageUrl).toContain('/Items/t1/');
    expect(art('Invented Genre').dim).toBe(true);
    // 16:9.
    const {width, height} = art('Invented Genre');
    expect(width / height).toBeCloseTo(16 / 9, 1);
  });

  it('rings the focused tile instead of growing it', async () => {
    const screen = await renderPage();
    await focus(screen.getByTestId('genre-tile-Other Genre'));
    expect(artOf(screen, 'Other Genre').focused).toBe(true);
    expect(artOf(screen, 'Invented Genre').focused).toBe(false);
  });

  // Moving between tiles flickered between pictures on the TV, so the page
  // has a plain background.
  it('shows no picture behind the tiles beside the rail', async () => {
    const setBackdrop = jest.fn();
    const screen = await renderPage(setBackdrop);
    await focus(screen.getByTestId('genre-tile-Other Genre'));
    expect(setBackdrop.mock.calls.some(([url]) => url)).toBe(false);
    expect(screen.queryByTestId('genres-backdrop')).toBeNull();
  });

  it('shows no picture behind the tiles outside the shell', async () => {
    const screen = await renderPage();
    expect(screen.queryByTestId('genres-backdrop')).toBeNull();
  });

  it('opens a genre, and comes back to the same tile focused', async () => {
    const first = await renderPage();
    const tile = first.getByTestId('genre-tile-Other Genre');
    await focus(tile);
    await act(async () => tile.props.onPress());
    expect(onSelectGenre).toHaveBeenCalledWith(
      expect.objectContaining({name: 'Other Genre', ids: ['g2']}),
    );
    first.unmount();

    const calls = mockedGenres.mock.calls.length;
    const back = await renderPage();
    // From the session: no second round of requests.
    expect(mockedGenres.mock.calls.length).toBe(calls);
    expect(
      back.getByTestId('genre-tile-Other Genre').props.hasTVPreferredFocus,
    ).toBe(true);
    expect(
      back.getByTestId('genre-tile-Invented Genre').props.hasTVPreferredFocus,
    ).toBeFalsy();
  });

  it('starts on the first tile the first time', async () => {
    const screen = await renderPage();
    expect(
      screen.getByTestId('genre-tile-Invented Genre').props.hasTVPreferredFocus,
    ).toBe(true);
  });

  it('shows a loading state, not tiles, while the genres are fetched', async () => {
    let answer: (
      value: Awaited<ReturnType<typeof getVideoGenres>>,
    ) => void = () => undefined;
    mockedGenres.mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    const screen = await renderPage();
    expect(screen.getByTestId('genres-loading')).toBeTruthy();
    expect(screen.queryAllByTestId(/^genre-tile-/)).toHaveLength(0);
    await act(async () =>
      answer([
        {id: 'g1', name: 'Invented Genre', count: 1},
        {id: 'g2', name: 'Other Genre', count: 1},
      ]),
    );
    await settle();
    expect(screen.queryByTestId('genres-loading')).toBeNull();
    expect(tileNames(screen)).toEqual(['Invented Genre', 'Other Genre']);
  });

  it('draws the tiles once the list is known, before their pictures', async () => {
    let answerItems: (
      value: Awaited<ReturnType<typeof getItems>>,
    ) => void = () => undefined;
    mockedItems.mockImplementation(
      () =>
        new Promise((resolve) => {
          answerItems = resolve;
        }),
    );
    const screen = await renderPage();
    expect(tileNames(screen)).toEqual([
      'Invented Genre',
      'Other Genre',
      'Zeta Genre',
    ]);
    // A plain fill until the picture arrives.
    expect(artOf(screen, 'Other Genre').imageUrl).toBeUndefined();
    await act(async () =>
      answerItems([
        {
          id: 't1',
          name: 'Sample Movie',
          type: 'Movie',
          genres: ['Other Genre'],
          backdropUrl: 'http://media.invalid/Items/t1/Images/Backdrop/0',
        },
      ]),
    );
    await settle();
    expect(artOf(screen, 'Other Genre').imageUrl).toContain('/Items/t1/');
  });

  it('offers Retry when the genres cannot be fetched', async () => {
    mockedGenres.mockRejectedValueOnce(new Error('offline'));
    const screen = await renderPage();
    expect(screen.getByTestId('genres-error')).toBeTruthy();
    expect(screen.queryAllByTestId(/^genre-tile-/)).toHaveLength(0);
    await act(async () => fireEvent.press(screen.getByTestId('genres-retry')));
    await settle();
    expect(screen.queryByTestId('genres-error')).toBeNull();
    expect(tileNames(screen)).toHaveLength(3);
  });

  it('says so when there are no genres', async () => {
    mockedGenres.mockResolvedValue([]);
    const screen = await renderPage();
    expect(screen.getByTestId('genres-empty')).toBeTruthy();
  });

  it('waits for the library list before asking when one is hidden', async () => {
    const page = (known: Array<{id: string; name: string; type: string}>) => (
      <GenresScreen
        libraries={known}
        hiddenLibraryIds={['lib-b']}
        onSelectGenre={onSelectGenre}
        serverProfile={profile}
      />
    );
    const screen = render(page([]));
    await settle();
    expect(mockedGenres).not.toHaveBeenCalled();
    expect(screen.queryByTestId('genres-empty')).toBeNull();

    screen.rerender(
      page([
        {id: 'lib-a', name: 'Sample Films', type: 'movies'},
        {id: 'lib-b', name: 'Sample Hidden', type: 'movies'},
      ]),
    );
    await settle();
    expect(mockedGenres.mock.calls.map((call) => call[3])).toEqual(['lib-a']);
  });
});
