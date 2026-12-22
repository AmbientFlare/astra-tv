jest.mock('../src/services/audioPlayer', () => ({
  audioPlayback: {
    getStatus: () => ({
      track: {
        id: 't1',
        name: 'Sample Track',
        imageUrl:
          'https://media.example.com/Items/al1/Images/Primary?fillWidth=200&quality=90&tag=x',
      },
      isPlaying: true,
      durationSeconds: 200,
      positionSeconds: 10,
    }),
    subscribe: () => () => undefined,
    togglePlayPause: jest.fn(),
  },
}));

import React from 'react';
import {Image} from 'react-native';
import {act, render} from '@testing-library/react-native';
import {EpisodeRow} from '../src/screens/SeriesScreen/EpisodeRow';
import {VideoPauseIdleVisual} from '../src/components/VideoPauseIdleVisual';
import {AUDIO_IDLE_DELAY_MS} from '../src/components/AudioIdleVisual';
import {NowPlayingBar} from '../src/components/NowPlayingBar';
import type {JellyfinMediaItem} from '../src/services/jellyfin/types';

const sizeOf = (uri: string) => {
  const params = new URL(uri).searchParams;
  return {
    fillWidth: params.get('fillWidth'),
    fillHeight: params.get('fillHeight'),
  };
};

describe('pictures are asked for at the size they are drawn', () => {
  it('an episode card, drawn 160 x 90 dp, asks for 320 x 200 px', () => {
    const view = render(
      <EpisodeRow
        episodes={[
          {
            id: 'e1',
            name: 'Sample Episode',
            type: 'Episode',
            indexNumber: 1,
            thumbUrl:
              'https://media.example.com/Items/e1/Images/Thumb?fillWidth=1280&quality=85&tag=t',
          } as JellyfinMediaItem,
        ]}
        state="ready"
        onFocusEpisode={jest.fn()}
        onSelectEpisode={jest.fn()}
        onMenuEpisode={jest.fn()}
        onRetry={jest.fn()}
      />,
    );
    const uri = view.getByTestId('episode-art-e1').props.source.uri;
    expect(sizeOf(uri)).toEqual({fillWidth: '320', fillHeight: '200'});
  });

  it('the paused-video art, drawn 195 dp square, asks for 400 px', () => {
    jest.useFakeTimers();
    try {
      const view = render(
        <VideoPauseIdleVisual
          artworkUrl="https://media.example.com/Items/m1/Images/Backdrop/0?fillWidth=1280&quality=85&tag=b"
          paused
          title="Sample Movie"
        />,
      );
      act(() => {
        jest.advanceTimersByTime(AUDIO_IDLE_DELAY_MS);
      });
      const uri = view.UNSAFE_getByType(Image).props.source.uri;
      expect(sizeOf(uri)).toEqual({fillWidth: '400', fillHeight: '400'});
      view.unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  it('the now-playing bar art, drawn 27 dp, asks for 80 px', () => {
    const view = render(<NowPlayingBar />);
    const uri = view.UNSAFE_getByType(Image).props.source.uri;
    expect(sizeOf(uri)).toEqual({fillWidth: '80', fillHeight: '80'});
  });
});
