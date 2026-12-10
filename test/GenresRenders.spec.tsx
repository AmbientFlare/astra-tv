/**
 * Moving focus across the Genres page redraws only the tiles whose focus
 * changed. The page draws again on each move (the backdrop follows focus),
 * and every tile is native art with its own picture. Names are invented.
 */
import React from 'react';
import {act, render} from '@testing-library/react-native';
import {GenresScreen} from '../src/screens/GenresScreen';
import {resetGenreSessions} from '../src/screens/GenresScreen/genreData';
import {getItems, getVideoGenres} from '../src/services/jellyfin';
import type {ServerProfile} from '../src/services/storage';

jest.mock('../src/services/jellyfin', () => ({
  ...jest.requireActual('../src/services/jellyfin'),
  getVideoGenres: jest.fn(),
  getItems: jest.fn(async () => []),
}));

// The stand-in has no memo of its own, so its count goes up each time the
// tile around it draws again.
const mockDraws = new Map<string, number>();
const mockLatestProps = new Map<string, Record<string, any>>();

jest.mock('@astra/home-native', () => {
  const MockReact = require('react');
  const actual = jest.requireActual('@astra/home-native');
  return {
    ...actual,
    AstraPressTarget: MockReact.forwardRef((props: any, ref: any) => {
      mockDraws.set(props.testID, (mockDraws.get(props.testID) ?? 0) + 1);
      mockLatestProps.set(props.testID, props);
      return MockReact.createElement(actual.AstraPressTarget, {...props, ref});
    }),
  };
});

const profile: ServerProfile = {
  accessToken: 'token-1',
  id: 'server:user',
  lastUsed: 1,
  name: 'Sample Server',
  serverType: 'jellyfin',
  serverUrl: 'http://media.invalid',
  userId: 'user-1',
};

const names = Array.from({length: 8}, (_, index) => `Invented Genre ${index}`);

const settle = async () => {
  await act(async () => {
    for (let turn = 0; turn < 12; turn += 1) {
      await Promise.resolve();
    }
  });
};

/** Focus as the press target reports it to the tile. */
const focusChange = (testID: string, focused: boolean) =>
  act(() => {
    const props = mockLatestProps.get(testID)!;
    if (focused) {
      props.onFocus();
    } else {
      props.onBlur();
    }
  });

beforeEach(() => {
  jest.clearAllMocks();
  resetGenreSessions();
  mockDraws.clear();
  mockLatestProps.clear();
  (getVideoGenres as jest.Mock).mockResolvedValue(
    names.map((name, index) => ({id: `g${index}`, name, count: index + 1})),
  );
});

describe('genres page redraws', () => {
  it('redraws only the tiles whose focus changed when focus moves', async () => {
    const onSelectGenre = jest.fn();
    render(
      <GenresScreen
        libraries={[]}
        hiddenLibraryIds={[]}
        onSelectGenre={onSelectGenre}
        serverProfile={profile}
      />,
    );
    await settle();
    focusChange('genre-tile-Invented Genre 0', true);
    const before = new Map(mockDraws);
    expect(before.get('genre-tile-Invented Genre 5')).toBeGreaterThan(0);

    focusChange('genre-tile-Invented Genre 0', false);
    focusChange('genre-tile-Invented Genre 1', true);

    const redrawn = [...before.keys()].filter(
      (id) => mockDraws.get(id) !== before.get(id),
    );
    expect(redrawn.sort()).toEqual([
      'genre-tile-Invented Genre 0',
      'genre-tile-Invented Genre 1',
    ]);
  });

  it("opens the tile's genre through the page's latest handler", async () => {
    const first = jest.fn();
    const page = (onSelectGenre: jest.Mock) => (
      <GenresScreen
        libraries={[]}
        hiddenLibraryIds={[]}
        onSelectGenre={onSelectGenre}
        serverProfile={profile}
      />
    );
    const screen = render(page(first));
    await settle();
    const latest = jest.fn();
    screen.rerender(page(latest));

    act(() => mockLatestProps.get('genre-tile-Invented Genre 6')!.onPress());

    expect(first).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledWith(
      expect.objectContaining({name: 'Invented Genre 6'}),
    );
  });
});
