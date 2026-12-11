import React from 'react';
import {render, act} from '@testing-library/react-native';

const mockVideos: any[] = [];
const mockManager = {
  addAppStateListener: jest.fn(() => ({remove: jest.fn()})),
  getComponentInstance: jest.fn(),
};
jest.mock('@amazon-devices/react-native-kepler', () => ({
  TVFocusGuideView: 'TVFocusGuideView',
  useKeplerAppStateManager: () => mockManager,
  useTVEventHandler: jest.fn(),
}));
jest.mock('@amazon-devices/react-native-w3cmedia', () => ({
  KeplerMediaControlHandler: class {},
  KeplerVideoSurfaceView: 'KeplerVideoSurfaceView',
  VideoPlayer: jest.fn().mockImplementation(() => {
    const v: any = {
      paused: true,
      duration: 1000,
      currentTime: 0,
      initialize: jest.fn(async () => undefined),
      setMediaControlFocus: jest.fn(async () => undefined),
      setSurfaceHandle: jest.fn(),
      clearSurfaceHandle: jest.fn(),
      deinitialize: jest.fn(async () => undefined),
      deinitializeSync: jest.fn(() => 'success'),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      load: jest.fn(),
      play: jest.fn(),
      pause: jest.fn(),
    };
    mockVideos.push(v);
    return v;
  }),
}));
jest.mock('@amazon-devices/keplerscript-netmgr-lib', () => ({
  configure: jest.fn(),
  addEventListener: () => () => undefined,
  refresh: jest.fn(async () => ({isConnected: true})),
}));
jest.mock('../src/services/jellyfin/trickplay', () => ({
  ...jest.requireActual('../src/services/jellyfin/trickplay'),
  getTrickplayInfo: jest.fn(async () => null),
}));
jest.mock('../src/components/VideoPauseIdleVisual', () => ({
  VideoPauseIdleVisual: () => null,
}));
jest.mock('@astra/user-engagement', () => ({
  releaseFreedMemory: jest.fn(),
  startVideoEngagement: jest.fn(),
  stopVideoEngagement: jest.fn(),
}));
jest.mock('../src/services/audioPlayer', () => ({
  audioPlayback: {stop: jest.fn(async () => undefined)},
}));
jest.mock('../src/services/storage', () => ({
  defaultPlaybackPrefs: {seekDurationSeconds: 10, maxBitrateBps: 1e8},
  defaultUserPreferences: {
    nextEpisodeAutoplay: false,
    nextEpisodeCountdownSeconds: 15,
    skipIntroCredits: 'ask',
    subtitleAppearance: 'shadow',
  },
  readPlaybackPreferences: jest.fn(async () => ({
    seekDurationSeconds: 10,
    maxBitrateBps: 1e8,
  })),
  getUserPreferences: jest.fn(async () => ({
    nextEpisodeAutoplay: false,
    nextEpisodeCountdownSeconds: 15,
    skipIntroCredits: 'ask',
    subtitleAppearance: 'shadow',
  })),
  recordPlayback: jest.fn(async () => 1),
  readSeriesTrackPick: jest.fn(async () => undefined),
  rememberSeriesTrackPick: jest.fn(async () => undefined),
  seriesTrackPickKey: (userId: string, seriesId: string) =>
    `${userId}:${seriesId}`,
  readVersionPick: jest.fn(async () => undefined),
}));
jest.mock('../src/services/jellyfin', () => ({
  getMediaSegments: jest.fn(async () => []),
  getAdjacentEpisodes: jest.fn(async () => []),
  getStreamUrl: jest.fn(),
  reportPlaybackStart: jest.fn(async () => undefined),
  reportPlaybackProgress: jest.fn(async () => undefined),
  reportPlaybackStopped: jest.fn(async () => undefined),
  sanitizeUrlForLog: () => 'redacted',
}));
jest.mock('../src/w3cmedia/shakaplayer/ShakaPlayer', () => ({
  ShakaPlayer: jest.fn().mockImplementation(() => ({
    load: jest.fn(async () => undefined),
    unload: jest.fn(async () => undefined),
    cancelLoad: jest.fn(async () => undefined),
    getDebugStats: jest.fn(() => ({buffered: {total: []}})),
    waitForAppendComplete: jest.fn(async () => undefined),
  })),
}));

import {PlayerScreen} from '../src/screens/PlayerScreen';
import {readVersionPick} from '../src/services/storage';
import {
  clearPrefetchedStream,
  prefetchStream,
} from '../src/services/episodePlayback/streamPrefetch';
import {getStreamUrl} from '../src/services/jellyfin';

const item: any = {
  id: 'film-1',
  name: 'Invented Film',
  type: 'Movie',
  runTimeTicks: 1000 * 10000000,
};
const stream: any = {
  itemId: item.id,
  mediaSourceId: 'a',
  playSessionId: 'session',
  url: 'https://server/video.m3u8',
  audioTracks: [],
  subtitleTracks: [],
  playMethod: 'Transcode',
  outputContainer: 'fMP4 HLS',
  runTimeTicks: item.runTimeTicks,
  qualityOptions: [],
};

const openPlayer = async (
  mediaSourceId?: string,
  shown: any = item,
  tracks: {audioStreamIndex?: number; subtitleStreamIndex?: number} = {},
) => {
  const view = render(
    <PlayerScreen
      accessToken="token"
      item={shown}
      mediaSourceId={mediaSourceId}
      {...tracks}
      serverUrl="https://server"
    />,
  );
  await act(async () => {
    await view
      .getByTestId('player-video-surface')
      .props.onSurfaceViewCreated('surface');
  });
  return view;
};

const prefetchKey = (change: Record<string, unknown> = {}) => ({
  serverUrl: 'https://server',
  userId: undefined,
  itemId: item.id,
  startTicks: 0,
  mediaSourceId: undefined,
  ...change,
});
const prefetched: any = {...stream, playSessionId: 'prefetched'};

describe('PlayerScreen with the next title fetched ahead', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    clearPrefetchedStream();
    (getStreamUrl as jest.Mock).mockResolvedValue(stream);
    (readVersionPick as jest.Mock).mockResolvedValue(undefined);
  });

  it('starts from the stream fetched ahead, without asking the server', async () => {
    prefetchStream(prefetchKey(), async () => prefetched);
    const view = await openPlayer();
    expect(getStreamUrl).not.toHaveBeenCalled();
    expect(mockVideos[mockVideos.length - 1]).toBeDefined();
    view.unmount();
  });

  it('asks the server when the viewer chose a track', async () => {
    prefetchStream(prefetchKey(), async () => prefetched);
    const view = await openPlayer(undefined, item, {audioStreamIndex: 2});
    expect(getStreamUrl).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it('asks the server when the fetch ahead was for something else', async () => {
    prefetchStream(prefetchKey({itemId: 'other'}), async () => prefetched);
    const view = await openPlayer();
    expect(getStreamUrl).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it('asks the server when the fetch ahead failed', async () => {
    let fail: (error: Error) => void = () => undefined;
    prefetchStream(
      prefetchKey(),
      () =>
        new Promise((_, reject) => {
          fail = reject;
        }),
    );
    const opening = openPlayer();
    fail(new Error('offline'));
    const view = await opening;
    await act(async () => undefined);
    expect(getStreamUrl).toHaveBeenCalledTimes(1);
    view.unmount();
  });
});
