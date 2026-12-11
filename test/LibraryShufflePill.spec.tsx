/**
 * The Shuffle pill on a library page: one press plays a random title from
 * the library and keeps going through the rest in a shuffled order.
 */
import 'react-native';
import {fireEvent, render, waitFor} from '@testing-library/react-native';
import React from 'react';

import {
  LibraryScreen,
  resetLibrarySessions,
} from '../src/screens/LibraryScreen';
import {
  getItemDetails,
  getItemsPage,
  getShuffleIds,
} from '../src/services/jellyfin';
import type {JellyfinMediaItem} from '../src/services/jellyfin';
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
  getItemsPage: jest.fn(),
  getItemDetails: jest.fn(),
  getShuffleIds: jest.fn(),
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

const card = (id: string, type = 'Movie'): JellyfinMediaItem => ({
  id,
  name: `Sample ${id}`,
  type,
});

const gridOf = (items: JellyfinMediaItem[]) =>
  jest.mocked(getItemsPage).mockResolvedValue({
    items,
    totalRecordCount: items.length,
  });

const renderLibrary = (
  props: Partial<React.ComponentProps<typeof LibraryScreen>> = {},
) => {
  const onPlayItem = jest.fn();
  const screen = render(
    <LibraryScreen
      libraryId="L1"
      libraryType="movies"
      menuVisible={false}
      onMenuVisibleChange={() => undefined}
      onPlayItem={onPlayItem}
      serverProfile={profile}
      {...props}
    />,
  );
  return {screen, onPlayItem};
};

beforeEach(() => {
  resetLibrarySessions();
  jest.clearAllMocks();
  jest
    .mocked(getItemDetails)
    .mockImplementation(async (_url, _token, _user, id) => card(id));
});

describe('the Shuffle pill', () => {
  it('shows on a movie library with titles', async () => {
    gridOf([card('m1'), card('m2')]);
    const {screen} = renderLibrary();
    await waitFor(() =>
      expect(screen.getByTestId('library-shuffle-button')).toBeTruthy(),
    );
    expect(screen.getByText('Shuffle')).toBeTruthy();
  });

  it('is hidden while the grid is empty', async () => {
    gridOf([]);
    const {screen} = renderLibrary();
    await waitFor(() =>
      expect(screen.queryByTestId('library-status-loading')).toBeNull(),
    );
    expect(screen.queryByTestId('library-shuffle-button')).toBeNull();
  });

  it('is hidden on a music library', async () => {
    gridOf([card('a1', 'MusicAlbum')]);
    const {screen} = renderLibrary({libraryType: 'music'});
    await waitFor(() =>
      expect(screen.queryByTestId('library-status-loading')).toBeNull(),
    );
    expect(screen.queryByTestId('library-shuffle-button')).toBeNull();
  });
});

describe('pressing Shuffle', () => {
  it('plays the first of a shuffled order of the library, and keeps going', async () => {
    gridOf([card('m1'), card('m2')]);
    jest.mocked(getShuffleIds).mockResolvedValue({
      items: [card('m5'), card('m6'), card('m7')],
      totalRecordCount: 3,
    });
    const {screen, onPlayItem} = renderLibrary();
    await waitFor(() => screen.getByTestId('library-shuffle-button'));
    fireEvent.press(screen.getByTestId('library-shuffle-button'));

    await waitFor(() => expect(onPlayItem).toHaveBeenCalledTimes(1));
    const [item, options] = onPlayItem.mock.calls[0];
    expect(options.shuffleIds).toHaveLength(3);
    expect([...options.shuffleIds].sort()).toEqual(['m5', 'm6', 'm7']);
    expect(item.id).toBe(options.shuffleIds[0]);
    expect(options.shuffleRepeat).toBe(true);
    expect(typeof options.shuffleSource?.next).toBe('function');
    expect(getShuffleIds).toHaveBeenCalledTimes(1);
    expect(jest.mocked(getShuffleIds).mock.calls[0][3]).toBe('L1');
    expect(jest.mocked(getShuffleIds).mock.calls[0][4]).toMatchObject({
      includeItemTypes: 'Movie',
      random: true,
    });
  });

  it('on a music video library plays its music videos', async () => {
    gridOf([card('v1', 'MusicVideo')]);
    jest.mocked(getShuffleIds).mockResolvedValue({
      items: [card('v8', 'MusicVideo'), card('v9', 'MusicVideo')],
      totalRecordCount: 2,
    });
    const {screen, onPlayItem} = renderLibrary({
      libraryId: 'L7',
      libraryType: 'musicvideos',
    });
    await waitFor(() => screen.getByTestId('library-shuffle-button'));
    fireEvent.press(screen.getByTestId('library-shuffle-button'));
    await waitFor(() => expect(onPlayItem).toHaveBeenCalledTimes(1));
    expect([...onPlayItem.mock.calls[0][1].shuffleIds].sort()).toEqual([
      'v8',
      'v9',
    ]);
    expect(jest.mocked(getShuffleIds).mock.calls[0][4].includeItemTypes).toBe(
      'Movie,Episode,MusicVideo,Video',
    );
  });

  it('on a shows library shuffles episodes, not series', async () => {
    gridOf([card('s1', 'Series')]);
    jest.mocked(getShuffleIds).mockResolvedValue({
      items: [card('e1', 'Episode')],
      totalRecordCount: 1,
    });
    const {screen, onPlayItem} = renderLibrary({
      libraryId: 'L3',
      libraryType: 'tvshows',
    });
    await waitFor(() => screen.getByTestId('library-shuffle-button'));
    fireEvent.press(screen.getByTestId('library-shuffle-button'));
    await waitFor(() => expect(onPlayItem).toHaveBeenCalledTimes(1));
    expect(jest.mocked(getShuffleIds).mock.calls[0][4].includeItemTypes).toBe(
      'Episode',
    );
    expect(onPlayItem.mock.calls[0][1].shuffleIds).toEqual(['e1']);
  });

  it('applies the active filters, but not the sort or a search', async () => {
    gridOf([card('m1')]);
    jest.mocked(getShuffleIds).mockResolvedValue({
      items: [card('m1')],
      totalRecordCount: 1,
    });
    const {screen, onPlayItem} = renderLibrary({
      initialSort: {by: 'dateAdded', descending: true},
      initialFilters: {watched: 'unwatched', genreIds: ['g1']},
    });
    await waitFor(() => screen.getByTestId('library-shuffle-button'));
    fireEvent.press(screen.getByTestId('library-shuffle-button'));
    await waitFor(() => expect(onPlayItem).toHaveBeenCalledTimes(1));
    const options = jest.mocked(getShuffleIds).mock.calls[0][4];
    expect(options).toMatchObject({
      filters: ['IsUnplayed'],
      genreIds: ['g1'],
      random: true,
    });
    expect(options).not.toHaveProperty('sortBy');
    expect(options).not.toHaveProperty('sortDescending');
    expect(options).not.toHaveProperty('searchTerm');
  });

  it('plays a title copied in from another server once', async () => {
    gridOf([card('m1')]);
    jest.mocked(getShuffleIds).mockResolvedValue({
      items: [
        {...card('local'), providerIds: {Tmdb: '42'}},
        {...card('remote'), providerIds: {Tmdb: '42'}, locationType: 'Remote'},
      ],
      totalRecordCount: 2,
    });
    const {screen, onPlayItem} = renderLibrary();
    await waitFor(() => screen.getByTestId('library-shuffle-button'));
    fireEvent.press(screen.getByTestId('library-shuffle-button'));
    await waitFor(() => expect(onPlayItem).toHaveBeenCalledTimes(1));
    expect(onPlayItem.mock.calls[0][1].shuffleIds).toEqual(['local']);
  });

  it('starts a big library after one request and extends the order later', async () => {
    gridOf([card('m1')]);
    const page = (from: number, count: number) =>
      Array.from({length: count}, (_, index) => card(`t${from + index}`));
    jest
      .mocked(getShuffleIds)
      .mockResolvedValueOnce({items: page(0, 20), totalRecordCount: 25000})
      .mockResolvedValueOnce({items: page(20, 100), totalRecordCount: 25000});
    const {screen, onPlayItem} = renderLibrary();
    await waitFor(() => screen.getByTestId('library-shuffle-button'));
    fireEvent.press(screen.getByTestId('library-shuffle-button'));
    await waitFor(() => expect(onPlayItem).toHaveBeenCalledTimes(1));
    expect(getShuffleIds).toHaveBeenCalledTimes(1);
    expect(jest.mocked(getShuffleIds).mock.calls[0][4].limit).toBe(20);
    const first = onPlayItem.mock.calls[0][1];
    expect(first.shuffleIds).toHaveLength(20);

    const more = await first.shuffleSource.next();
    expect(getShuffleIds).toHaveBeenCalledTimes(2);
    expect(more).toHaveLength(100);
    expect(more.some((id: string) => first.shuffleIds.includes(id))).toBe(
      false,
    );
  });

  it('says so when the shuffle cannot start', async () => {
    gridOf([card('m1')]);
    jest.mocked(getShuffleIds).mockRejectedValue(new Error('offline'));
    const {screen, onPlayItem} = renderLibrary();
    await waitFor(() => screen.getByTestId('library-shuffle-button'));
    fireEvent.press(screen.getByTestId('library-shuffle-button'));
    await waitFor(() =>
      expect(screen.getByText('Could not start the shuffle.')).toBeTruthy(),
    );
    expect(onPlayItem).not.toHaveBeenCalled();
  });
});
