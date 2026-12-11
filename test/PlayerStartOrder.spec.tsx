import React from 'react';
import {render, act} from '@testing-library/react-native';

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return {promise, resolve, reject};
};
const mockVideos: any[] = [];
// Set by the Shaka module factory, which only runs the first time the player
// asks for the stream engine.
let mockEngineLoaded = false;
let mockLoadGate: Promise<void> | undefined;
let mockInitialize: () => Promise<void> = async () => undefined;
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
      initialize: jest.fn(() => mockInitialize()),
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
jest.mock('../src/services/jellyfin/liveTv', () => ({
  ...jest.requireActual('../src/services/jellyfin/liveTv'),
  closeLiveStream: jest.fn(async () => undefined),
}));
jest.mock('../src/services/serverCapabilities', () => ({
  ...jest.requireActual('../src/services/serverCapabilities'),
  getServerCapabilities: jest.fn(),
  recordTranscodeProbe: jest.fn(async () => undefined),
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
  canServerTranscodeVideo: jest.fn(async () => true),
  getMediaSegments: jest.fn(async () => []),
  getAdjacentEpisodes: jest.fn(async () => []),
  getStreamUrl: jest.fn(),
  reportPlaybackStart: jest.fn(async () => undefined),
  reportPlaybackProgress: jest.fn(async () => undefined),
  reportPlaybackStopped: jest.fn(async () => undefined),
  sanitizeUrlForLog: () => 'redacted',
}));
jest.mock('../src/w3cmedia/shakaplayer/ShakaPlayer', () => {
  mockEngineLoaded = true;
  return {
    ShakaPlayer: jest.fn().mockImplementation(() => ({
      load: jest.fn(() => mockLoadGate ?? Promise.resolve()),
      unload: jest.fn(async () => undefined),
      cancelLoad: jest.fn(async () => undefined),
      getDebugStats: jest.fn(() => ({buffered: {total: []}})),
      waitForAppendComplete: jest.fn(async () => undefined),
    })),
  };
});

import {PlayerScreen} from '../src/screens/PlayerScreen';
import {readSeriesTrackPick, readVersionPick} from '../src/services/storage';
import {
  canServerTranscodeVideo,
  getStreamUrl,
  reportPlaybackStart,
} from '../src/services/jellyfin';
import {getTrickplayInfo} from '../src/services/jellyfin/trickplay';
import {closeLiveStream} from '../src/services/jellyfin/liveTv';
import {
  defaultServerCapabilities,
  getServerCapabilities,
} from '../src/services/serverCapabilities';

const film: any = {
  id: 'film-1',
  name: 'Sample Movie',
  type: 'Movie',
  runTimeTicks: 1000 * 10000000,
};
const episode: any = {
  id: 'episode-1',
  name: 'Sample Episode',
  type: 'Episode',
  seriesId: 'series-1',
  seriesName: 'Sample Series',
  runTimeTicks: 1000 * 10000000,
};
const stream: any = {
  itemId: film.id,
  mediaSourceId: 'a',
  playSessionId: 'session',
  url: 'https://server/video.m3u8',
  audioTracks: [],
  subtitleTracks: [],
  playMethod: 'Transcode',
  outputContainer: 'fMP4 HLS',
  runTimeTicks: film.runTimeTicks,
  qualityOptions: [],
};
const flush = async () => {
  for (let n = 0; n < 40; n++) {
    await Promise.resolve();
  }
};

const mount = (item: any = film, userId?: string) =>
  render(
    <PlayerScreen
      accessToken="token"
      item={item}
      serverUrl="https://server"
      userId={userId}
    />,
  );
/**
 * Creates the surface without waiting for the start to finish. The pending
 * start comes back boxed, or the async helper would wait for it.
 */
const beginStart = async (view: ReturnType<typeof mount>) => {
  let started!: Promise<void>;
  await act(async () => {
    started = view
      .getByTestId('player-video-surface')
      .props.onSurfaceViewCreated('surface');
    await flush();
  });
  return {started};
};
const finish = async ({started}: {started: Promise<void>}) => {
  await act(async () => {
    await started;
    await flush();
  });
};

describe('PlayerScreen start order', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockVideos.length = 0;
    mockLoadGate = undefined;
    mockInitialize = async () => undefined;
    (getStreamUrl as jest.Mock).mockResolvedValue(stream);
    (readVersionPick as jest.Mock).mockResolvedValue(undefined);
    (readSeriesTrackPick as jest.Mock).mockResolvedValue(undefined);
    (getServerCapabilities as jest.Mock).mockResolvedValue(
      defaultServerCapabilities,
    );
  });

  // First in the file: the module factory only runs once per file.
  it('loads the stream engine while the stream is still being asked for', async () => {
    const answer = deferred<any>();
    (getStreamUrl as jest.Mock).mockReturnValue(answer.promise);
    expect(mockEngineLoaded).toBe(false);
    const view = mount();
    const started = await beginStart(view);
    const requested = (getStreamUrl as jest.Mock).mock.calls.length;
    const loadedWhileWaiting = mockEngineLoaded;
    answer.resolve(stream);
    await finish(started);
    view.unmount();
    expect(requested).toBe(1);
    expect(loadedWhileWaiting).toBe(true);
  });

  it('asks for the stream while the video player is still initializing', async () => {
    const initialized = deferred<void>();
    mockInitialize = () => initialized.promise;
    const view = mount();
    const started = await beginStart(view);
    expect(mockVideos[0].initialize).toHaveBeenCalled();
    expect(getStreamUrl).toHaveBeenCalledTimes(1);
    // Nothing is loaded into a player that is not ready yet.
    expect(mockVideos[0].setSurfaceHandle).not.toHaveBeenCalled();
    initialized.resolve();
    await finish(started);
    expect(mockVideos[0].setSurfaceHandle).toHaveBeenCalledWith('surface');
    expect(reportPlaybackStart).toHaveBeenCalledTimes(1);
    expect(
      view
        .queryAllByTestId('native-host')
        .some((h) => String(h.props.model ?? '').startsWith('startupError')),
    ).toBe(false);
    view.unmount();
  });

  it('reads the remembered version and the series track pick together', async () => {
    const versionPick = deferred<string | undefined>();
    (readVersionPick as jest.Mock).mockReturnValue(versionPick.promise);
    const view = mount(episode, 'user-1');
    const started = await beginStart(view);
    expect(readVersionPick).toHaveBeenCalledWith('episode-1');
    expect(readSeriesTrackPick).toHaveBeenCalledWith('user-1:series-1');
    expect(getStreamUrl).not.toHaveBeenCalled();
    versionPick.resolve('b');
    await finish(started);
    expect((getStreamUrl as jest.Mock).mock.calls[0][5].mediaSourceId).toBe(
      'b',
    );
    view.unmount();
  });

  it('asks for the stream only once the server transcode verdict is read', async () => {
    const verdict = deferred<any>();
    (getServerCapabilities as jest.Mock).mockReturnValue(verdict.promise);
    const heavy = {
      ...film,
      mediaStreams: [{type: 'Video', bitRate: 60_000_000}],
    };
    const view = mount(heavy, 'user-1');
    const started = await beginStart(view);
    expect(getStreamUrl).not.toHaveBeenCalled();
    verdict.resolve({
      ...defaultServerCapabilities,
      videoTranscode: 'unable',
      lastTranscodeProbeAtMs: Date.now(),
    });
    await finish(started);
    // The recorded failure holds: no policy request, no forced re-encode.
    expect(canServerTranscodeVideo).not.toHaveBeenCalled();
    expect((getStreamUrl as jest.Mock).mock.calls[0][5].forceTranscode).toBe(
      false,
    );
    view.unmount();
  });

  it('closes a live stream the request opened when the player fails to start', async () => {
    const answer = deferred<any>();
    (getStreamUrl as jest.Mock).mockImplementation(
      (_server, _token, _id, _user, _ticks, options) => {
        options.onLiveStreamOpened?.('live-1');
        return answer.promise;
      },
    );
    mockInitialize = async () => {
      throw new Error('decoder unavailable');
    };
    const channel = {
      id: 'channel-1',
      name: 'Sample Channel',
      type: 'TvChannel',
    };
    const view = mount(channel, 'user-1');
    const started = await beginStart(view);
    // The failure waits for the stream request rather than releasing under it.
    expect(closeLiveStream).not.toHaveBeenCalled();
    answer.resolve({...stream, itemId: channel.id, liveStreamId: 'live-1'});
    await finish(started);
    expect(closeLiveStream).toHaveBeenCalledWith(
      expect.objectContaining({serverUrl: 'https://server'}),
      'live-1',
    );
    expect(reportPlaybackStart).not.toHaveBeenCalled();
    view.unmount();
  });

  it('does not fetch seek thumbnails before the first frame', async () => {
    const loaded = deferred<void>();
    mockLoadGate = loaded.promise;
    const view = mount();
    const started = await beginStart(view);
    expect(getStreamUrl).toHaveBeenCalledTimes(1);
    expect(getTrickplayInfo).not.toHaveBeenCalled();
    loaded.resolve();
    await finish(started);
    expect(mockVideos[0].play).toHaveBeenCalled();
    expect(getTrickplayInfo).toHaveBeenCalledTimes(1);
    view.unmount();
  });
});
