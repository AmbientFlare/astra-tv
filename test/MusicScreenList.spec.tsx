import React from 'react';
import {FlatList} from 'react-native';
import {render, waitFor} from '@testing-library/react-native';
import {MusicScreen} from '../src/screens/MusicScreen';
import type {ServerProfile} from '../src/services/storage';

jest.mock('../src/services/jellyfin/music', () => ({
  ...jest.requireActual('../src/services/jellyfin/music'),
  getAlbumArtists: jest.fn(async () => ({
    items: [{id: 'a1', name: 'Example Artist'}],
    startIndex: 0,
    totalCount: 1,
  })),
}));

const profile = {
  accessToken: 'token',
  serverUrl: 'http://jellyfin.test',
  userId: 'user',
} as ServerProfile;

describe('the Music list', () => {
  it('does not ask the TV to unmount clipped tiles, which blanks the list', async () => {
    const view = render(<MusicScreen serverProfile={profile} />);

    await waitFor(() => view.getByTestId('music-item-a1'));
    expect(
      view.UNSAFE_getByType(FlatList).props.removeClippedSubviews,
    ).not.toBe(true);
  });
});
