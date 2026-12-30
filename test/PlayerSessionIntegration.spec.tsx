import {t} from '../src/i18n';
import React from 'react';
import {StyleSheet} from 'react-native';
import {getTrickplayInfo} from '../src/services/jellyfin/trickplay';
import {render, act} from '@testing-library/react-native';
import {
  releaseFreedMemory,
  startVideoEngagement,
  stopVideoEngagement,
} from '@astra/user-engagement';

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return {promise, resolve};
};
const mockVideos: any[] = [];
const mockShakas: any[] = [];
let mockRemote: (event: any) => void;
let mockPlayEmitsPlaying = true;
const mockClaimFocus = jest.fn(async () => undefined);
let mockLoadGate: Promise<void> | undefined;
let mockAppState: (state: string) => void;
const mockManager = {
  addAppStateListener: jest.fn((_event, callback) => {
    mockAppState = callback;
    return {remove: jest.fn()};
  }),
  getComponentInstance: jest.fn(),
};
jest.mock('@amazon-devices/react-native-kepler', () => ({
  TVFocusGuideView: 'TVFocusGuideView',
  useKeplerAppStateManager: () => mockManager,
  useTVEventHandler: (handler: any) => {
    mockRemote = handler;
  },
}));
jest.mock('@amazon-devices/react-native-w3cmedia', () => ({
  KeplerMediaControlHandler: class {},
  KeplerVideoSurfaceView: 'KeplerVideoSurfaceView',
  VideoPlayer: jest.fn().mockImplementation(() => {
    const listeners = new Map<string, Set<() => void>>();
    const v: any = {
      paused: true,
      duration: 1000,
      currentTime: 0,
      emit: (event: string) => listeners.get(event)?.forEach((fn) => fn()),
      initialize: jest.fn(async () => undefined),
      setMediaControlFocus: jest.fn(() => mockClaimFocus()),
      setSurfaceHandle: jest.fn(),
      clearSurfaceHandle: jest.fn(),
      deinitialize: jest.fn(async () => undefined),
      deinitializeSync: jest.fn(() => 'success'),
      addEventListener: (event: string, fn: () => void) => {
        const set = listeners.get(event) ?? new Set();
        set.add(fn);
        listeners.set(event, set);
      },
      removeEventListener: (event: string, fn: () => void) =>
        listeners.get(event)?.delete(fn),
      load: jest.fn(),
    };
    v.play = jest.fn(() => {
      v.paused = false;
      if (mockPlayEmitsPlaying) {
        v.emit('playing');
      }
    });
    v.pause = jest.fn(() => {
      v.paused = true;
      v.emit('pause');
    });
    mockVideos.push(v);
    return v;
  }),
}));
let mockNetListener: ((state: {isConnected: boolean}) => void) | null = null;
const mockNetRefresh = jest.fn(async () => ({isConnected: true}));
jest.mock('@amazon-devices/keplerscript-netmgr-lib', () => ({
  configure: jest.fn(),
  addEventListener: (listener: typeof mockNetListener) => {
    mockNetListener = listener;
    return () => {
      mockNetListener = null;
    };
  },
  refresh: () => mockNetRefresh(),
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
  // An episode in a series reads and writes the per-series track pick.
  readSeriesTrackPick: jest.fn(async () => undefined),
  rememberSeriesTrackPick: jest.fn(async () => undefined),
  readVersionPick: jest.fn(async () => undefined),
  seriesTrackPickKey: (userId: string, seriesId: string) =>
    `${userId}:${seriesId}`,
}));
jest.mock('../src/services/jellyfin', () => ({
  getMediaSegments: jest.fn(async () => []),
  getAdjacentEpisodes: jest.fn(async () => []),
  getItemDetails: jest.fn(),
  getStreamUrl: jest.fn(),
  reportPlaybackStart: jest.fn(async () => undefined),
  reportPlaybackProgress: jest.fn(async () => undefined),
  reportPlaybackStopped: jest.fn(async () => undefined),
  sanitizeUrlForLog: () => 'redacted',
}));
jest.mock('../src/w3cmedia/shakaplayer/ShakaPlayer', () => ({
  ShakaPlayer: jest.fn().mockImplementation((_video, settings) => {
    const player = {
      settings,
      load: jest.fn(() => mockLoadGate ?? Promise.resolve()),
      unload: jest.fn(async () => undefined),
      cancelLoad: jest.fn(async () => undefined),
      getDebugStats: jest.fn(() => ({buffered: {total: []}})),
      waitForAppendComplete: jest.fn(async () => undefined),
    };
    mockShakas.push(player);
    return player;
  }),
}));

import {
  PlayerScreen,
  ExternalSubtitleOverlay,
} from '../src/screens/PlayerScreen';
import {getSleepTimer, setSleepTimer} from '../src/services/sleepTimer';
import {audioPlayback} from '../src/services/audioPlayer';
import {getUserPreferences, recordPlayback} from '../src/services/storage';
import {createPositionStore} from '../src/screens/PlayerScreen/positionStore';
import * as playbackStats from '../src/services/telemetry/playbackStats';
import {
  cannotEncodeHevc,
  noteHevcEncodeFailure,
  resetHevcEncodeFailures,
} from '../src/services/playbackHealth/hevcEncode';
import {ServerResponseError} from '../src/services/jellyfin/http';
import {
  getAdjacentEpisodes,
  getItemDetails,
  getStreamUrl,
  reportPlaybackProgress,
  reportPlaybackStart,
  reportPlaybackStopped,
} from '../src/services/jellyfin';

const item: any = {
  id: 'movie-1',
  name: 'Movie',
  type: 'Movie',
  runTimeTicks: 1000 * 10000000,
};
const stream: any = {
  itemId: item.id,
  mediaSourceId: 'source',
  playSessionId: 'session',
  url: 'https://server/video.m3u8',
  audioTracks: [],
  subtitleTracks: [],
  playMethod: 'Transcode',
  outputContainer: 'fMP4 HLS',
  runTimeTicks: item.runTimeTicks,
  qualityOptions: [],
};
// The overlay is drawn by native views, which the mock renders as plain
// hosts; tell them apart by the props only each one carries.
const hostWith = (view: ReturnType<typeof mount>, prop: string) =>
  view.queryAllByTestId('native-host').find((h) => prop in h.props);
const seekHost = (view: ReturnType<typeof mount>) =>
  hostWith(view, 'targetLabel');
const controlsShown = (view: ReturnType<typeof mount>) =>
  hostWith(view, 'showBottom')?.props.showBottom === true;
// The prompt on screen, by the kind the native prompt view was given.
const promptKind = (view: ReturnType<typeof mount>) => {
  const model = hostWith(view, 'progressMs')?.props.model;
  return typeof model === 'string' && model !== ''
    ? model.split('\u001f')[0]
    : null;
};
// The options panel's native view, present while the options layer is open.
const optionsHost = (view: ReturnType<typeof mount>) =>
  hostWith(view, 'focusColumn');
const previewText = (view: ReturnType<typeof mount>) => {
  const bar = seekHost(view);
  return bar ? `${bar.props.stepLabel} ${bar.props.targetLabel}` : '';
};

// A remote press, spaced past the 350 ms same-key dedupe.
const tap = async (eventType: string) => {
  await new Promise((resolve) => setTimeout(resolve, 400));
  await act(async () => {
    mockRemote({eventType, eventKeyAction: 0});
    await flush();
  });
};

const flush = async () => {
  for (let n = 0; n < 30; n++) {
    await Promise.resolve();
  }
};
const mount = () =>
  render(
    <PlayerScreen accessToken="token" item={item} serverUrl="https://server" />,
  );
const start = async (view: ReturnType<typeof mount>) => {
  await act(async () => {
    await view
      .getByTestId('player-video-surface')
      .props.onSurfaceViewCreated('surface');
  });
};

describe('PlayerScreen native session integration', () => {
  describe('remote seeking', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    const atPosition = async (position = 100) => {
      const view = mount();
      await start(view);
      const video = mockVideos[0];
      await act(async () => {
        video.currentTime = position;
        video.emit('timeupdate');
      });
      return {view, video};
    };
    const press = async (eventType: string, eventKeyAction = 0) => {
      await act(async () => {
        mockRemote({eventType, eventKeyAction});
        await flush();
      });
    };
    const advance = async (ms = 800) => {
      await act(async () => {
        jest.advanceTimersByTime(ms);
        await flush();
      });
    };
    const dispose = async (view: ReturnType<typeof mount>) => {
      await act(async () => {
        view.unmount();
        await flush();
      });
    };

    it.each([
      ['HE-AAC', 'mp4', false],
      ['HE-AACv2', 'fMP4 HLS', false],
      ['LC', 'mp4', true],
      ['HE-AAC', 'ts', true],
    ] as const)(
      'handles a frozen %s startup in %s',
      async (profile, container, copy) => {
        (getStreamUrl as jest.Mock).mockResolvedValueOnce({
          ...stream,
          sourceAudioProfile: profile,
          sourceAudioCodec: 'aac',
          audioDeliveryMethod: 'Copy',
          outputContainer: container,
        });
        const {view} = await atPosition(0);
        await advance(39000);
        const calls = (getStreamUrl as jest.Mock).mock.calls;
        expect(calls[0][5].allowAudioStreamCopy).toBe(true);
        expect(calls[1][5]).toMatchObject({
          allowAudioStreamCopy: copy,
          forceTranscode: false,
        });
        await dispose(view);
      },
    );

    describe('HEVC the server cannot encode (issue #148)', () => {
      const hevc = {
        ...stream,
        playMethod: 'Transcode',
        outputVideoCodec: 'hevc',
      };
      const preferences = () =>
        (getStreamUrl as jest.Mock).mock.calls.map(
          (call) => call[5].preferH264,
        );
      beforeEach(() => {
        resetHevcEncodeFailures();
        (getStreamUrl as jest.Mock).mockResolvedValue(hevc);
      });
      afterEach(() => {
        resetHevcEncodeFailures();
        (getStreamUrl as jest.Mock).mockResolvedValue(stream);
      });

      it('retries with H.264 when nothing was ever decoded', async () => {
        const {view} = await atPosition(0);
        await advance(39000);
        expect(preferences().slice(0, 2)).toEqual([false, true]);
        await dispose(view);
      });

      it('keeps HEVC when a stream that was playing goes quiet', async () => {
        const {view, video} = await atPosition(0);
        video.getVideoPlaybackQuality = () => ({
          totalVideoFrames: 240,
          droppedVideoFrames: 0,
        });
        await advance(10000);
        // The reload gets nothing either: a slow server, not a missing encoder.
        await advance(39000);
        await advance(39000);
        expect(preferences().length).toBeGreaterThan(2);
        expect(preferences()).not.toContain(true);
        await dispose(view);
      });

      it('retries with H.264 when the load itself is turned down', async () => {
        mockLoadGate = Promise.reject(new Error('Stream engine error'));
        mockLoadGate.catch(() => undefined);
        const view = mount();
        await start(view);
        mockLoadGate = undefined;
        await advance(5000);
        expect(preferences()).toEqual([false, true]);
        expect(view.queryByText(t('player.unableToPlay'))).toBeNull();
        await dispose(view);
      });

      const showFrames = () => {
        mockVideos[mockVideos.length - 1].getVideoPlaybackQuality = () => ({
          totalVideoFrames: 48,
          droppedVideoFrames: 0,
        });
      };

      it('remembers the server once the H.264 retry plays', async () => {
        const {view} = await atPosition(0);
        await act(async () => {
          mockShakas[0].settings.onError({
            source: 'shaka',
            severity: 2,
            category: 1,
            code: 1001,
            httpStatus: 500,
          });
          await flush();
        });
        await advance(5000);
        expect(preferences()).toEqual([false, true]);
        expect(cannotEncodeHevc('https://server')).toBe(false);
        showFrames();
        await advance(3000);
        expect(cannotEncodeHevc('https://server')).toBe(true);
        await dispose(view);
      });

      it('remembers a server whose encoder error turned the load down', async () => {
        mockLoadGate = Promise.reject({
          code: 1001,
          category: 1,
          severity: 2,
          data: ['', 500, '', {}, 1],
        });
        mockLoadGate.catch(() => undefined);
        const view = mount();
        await start(view);
        mockLoadGate = undefined;
        await advance(5000);
        expect(preferences()).toEqual([false, true]);
        await advance(1000);
        expect(mockVideos.length).toBe(2);
        showFrames();
        await advance(3000);
        expect(cannotEncodeHevc('https://server')).toBe(true);
        await dispose(view);
      });

      it('does not hold a slow start against the server', async () => {
        const {view} = await atPosition(0);
        await advance(39000);
        expect(preferences().slice(0, 2)).toEqual([false, true]);
        showFrames();
        await advance(6000);
        expect(cannotEncodeHevc('https://server')).toBe(false);
        await dispose(view);
      });

      it('asks for H.264 from the start once it has rescued a title', async () => {
        noteHevcEncodeFailure('https://server');
        const {view} = await atPosition(0);
        expect(preferences()).toEqual([true]);
        await dispose(view);
      });

      it('leaves other codecs to the ordinary retry', async () => {
        (getStreamUrl as jest.Mock).mockResolvedValue({
          ...stream,
          playMethod: 'Transcode',
          outputVideoCodec: 'h264',
        });
        const {view} = await atPosition(0);
        await advance(39000);
        expect(preferences().slice(0, 2)).toEqual([false, false]);
        await dispose(view);
      });
    });

    it.each(['play', 'playpause', 'playPause'])(
      'ignores the duplicate %s key after Vega resumes playback',
      async (key) => {
        const {view, video} = await atPosition();
        await act(async () => {
          video.pause();
          video.play();
        });
        await press(key);
        expect(video.paused).toBe(false);
        await dispose(view);
      },
    );

    it('keeps Play/Pause working when Vega declines media focus', async () => {
      mockClaimFocus.mockRejectedValueOnce(new Error('focus unavailable'));
      const {view, video} = await atPosition();
      await press('play');
      expect(video.paused).toBe(true);
      await advance();
      await press('play');
      expect(video.paused).toBe(false);
      await dispose(view);
    });

    it('accelerates a held direction without seeking at each preview step', async () => {
      const {view, video} = await atPosition();
      await press('right');
      for (let n = 1; n <= 25; n++) {
        await advance(100);
        await press('right_down');
      }
      expect(video.currentTime).toBe(100);
      expect(previewText(view)).toContain('+60 s');
      expect(previewText(view)).toContain('11:50');
      expect(getStreamUrl).toHaveBeenCalledTimes(1);
      await press('right_up');
      await advance();
      expect(getStreamUrl).toHaveBeenCalledTimes(2);
      expect((getStreamUrl as jest.Mock).mock.calls[1][4]).toBe(710 * 10000000);
      await dispose(view);
    });

    it('keeps rapid taps precise when every press has a release', async () => {
      const {view, video} = await atPosition();
      for (let n = 0; n < 15; n++) {
        await press('right');
        await press('right', 1);
        await advance(100);
      }
      expect(video.currentTime).toBe(100);
      expect(previewText(view)).toContain('4:10');
      await advance();
      expect((getStreamUrl as jest.Mock).mock.calls[1][4]).toBe(250 * 10000000);
      await dispose(view);
    });

    it('accelerates dedicated transport commands and resets on reversal', async () => {
      const {view, video} = await atPosition();
      const handler = video.setMediaControlFocus.mock.calls[0][1];
      for (let n = 0; n <= 10; n++) {
        await act(async () => {
          await handler.handleFastForward();
        });
        if (n < 10) {
          await advance(100);
        }
      }
      expect(previewText(view)).toContain('+30 s');
      await act(async () => {
        await handler.handleRewind();
      });
      expect(previewText(view)).toContain('10 s');
      await press('skip_backward_up');
      await press('back');
      await advance();
      expect(video.currentTime).toBe(100);
      expect(getStreamUrl).toHaveBeenCalledTimes(1);
      await dispose(view);
    });

    it('combines directional presses and ignores both key-up forms', async () => {
      const {view, video} = await atPosition();
      await press('right');
      await press('right', 1);
      await press('right_up');
      await press('right');
      await press('left');
      expect(video.currentTime).toBe(100);
      expect(previewText(view)).toContain('1:50');
      await advance();
      expect(video.currentTime).toBe(110);
      expect(getStreamUrl).toHaveBeenCalledTimes(1);
      await act(async () => {
        video.emit('seeked');
        await flush();
      });
      await dispose(view);
    });

    it('keeps seeking available when thumbnail metadata fails', async () => {
      (getTrickplayInfo as jest.Mock).mockRejectedValueOnce(
        new Error('no previews'),
      );
      const {view, video} = await atPosition();
      await press('right');
      await advance();
      expect(video.currentTime).toBe(110);
      expect(seekHost(view)?.props.thumbUrl ?? '').toBe('');
      await act(async () => {
        video.emit('seeked');
        await flush();
      });
      await dispose(view);
    });

    it('uses KMC exclusively for dedicated keys and shares the directional target', async () => {
      const {view, video} = await atPosition();
      const handler = video.setMediaControlFocus.mock.calls[0][1];
      await press('skip_forward');
      await act(async () => {
        await handler.handleFastForward();
      });
      await press('right');
      await press('skip_backward');
      await act(async () => {
        await handler.handleRewind();
      });
      expect(previewText(view)).toContain('1:50');
      await advance();
      expect(video.currentTime).toBe(110);
      await act(async () => {
        video.emit('seeked');
        await flush();
      });
      await dispose(view);
    });

    it('cancels a preview with Back and commits early with Select', async () => {
      const {view, video} = await atPosition();
      video.buffered = {length: 1, start: () => 85, end: () => 125};
      await press('right');
      await press('back');
      await advance();
      expect(video.currentTime).toBe(100);
      await press('left');
      await press('select');
      expect(video.currentTime).toBe(90);
      await act(async () => {
        video.emit('seeked');
        await flush();
      });
      await press('select_up');
      expect(video.paused).toBe(false);
      await dispose(view);
    });

    it('holds the target through stale native updates and serializes subsequent seeks', async () => {
      const {view, video} = await atPosition();
      await press('right');
      await advance();
      await act(async () => {
        video.currentTime = 100;
        video.emit('timeupdate');
      });
      expect(previewText(view)).toContain('1:50');
      await press('right');
      await press('right');
      await advance();
      expect(video.currentTime).toBe(100);
      await act(async () => {
        video.currentTime = 110;
        video.emit('seeked');
        await flush();
      });
      expect(video.currentTime).toBe(130);
      await act(async () => {
        video.emit('seeked');
        await flush();
      });
      await dispose(view);
    });

    it('requests actual playback at 16:36 on an untrimmed HLS timeline', async () => {
      const view = render(
        <PlayerScreen
          accessToken="token"
          serverUrl="https://server"
          item={{
            ...item,
            runTimeTicks: 3367 * 10000000,
            resumePositionTicks: 996 * 10000000,
          }}
        />,
      );
      await start(view);
      const video = mockVideos[0];
      await act(async () => {
        video.currentTime = 12;
        video.emit('timeupdate');
        await flush();
      });
      await dispose(view);
      expect(reportPlaybackStopped).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        expect.objectContaining({positionTicks: 12 * 10000000}),
      );
      expect(mockShakas[0].load.mock.calls[0][0].startTime).toBe(996);
    });

    it('seeks a resumed HLS stream on its media timeline', async () => {
      const {view, video} = await atPosition(0);
      await act(async () => {
        mockShakas[0].settings.onTimelineReady({skippedSeconds: 600});
        video.emit('playing');
      });
      await press('right');
      await advance();
      expect(video.currentTime).toBe(10);
      expect(previewText(view)).toContain('10:10');
      await act(async () => {
        video.emit('seeked');
        await flush();
      });
      await dispose(view);
    });

    it('reloads once for a combined long jump and keeps paused playback paused', async () => {
      const {view, video} = await atPosition();
      await act(async () => {
        video.pause();
      });
      for (let n = 0; n < 6; n++) {
        await press('right');
      }
      expect(getStreamUrl).toHaveBeenCalledTimes(1);
      await advance();
      expect(getStreamUrl).toHaveBeenCalledTimes(2);
      expect((getStreamUrl as jest.Mock).mock.calls[1][4]).toBe(160 * 10000000);
      expect(mockShakas[1].load.mock.calls[0][0].startTime).toBe(160);
      expect(mockVideos[1].paused).toBe(true);
      await dispose(view);
    });

    it('preserves pause after a short seek', async () => {
      const {view, video} = await atPosition();
      await act(async () => {
        video.pause();
      });
      await press('right');
      await advance();
      await act(async () => {
        video.emit('seeked');
        await flush();
      });
      expect(video.paused).toBe(true);
      await dispose(view);
    });

    it.each([
      ['ts', false],
      ['ts', true],
      ['mp4', false],
      ['mp4', true],
    ])(
      'rewinds HLS in %s in place only if the target is buffered (buffered=%s)',
      async (outputContainer, buffered) => {
        (getStreamUrl as jest.Mock).mockResolvedValue({
          ...stream,
          outputContainer,
        });
        const {view, video} = await atPosition(85);
        video.buffered = {
          length: 1,
          start: () => (buffered ? 50 : 80),
          end: () => 125,
        };
        await press('left');
        await press('left');
        await advance();
        if (buffered) {
          expect(video.currentTime).toBe(65);
          expect(getStreamUrl).toHaveBeenCalledTimes(1);
          await act(async () => {
            video.emit('seeked');
            await flush();
          });
        } else {
          expect(video.currentTime).toBe(85);
          expect(getStreamUrl).toHaveBeenCalledTimes(2);
          expect((getStreamUrl as jest.Mock).mock.calls[1][4]).toBe(
            65 * 10000000,
          );
        }
        await dispose(view);
      },
    );

    it('waits for a direct-file reload to seek instead of leaving a delayed resume timer', async () => {
      (getStreamUrl as jest.Mock).mockResolvedValue({
        ...stream,
        url: 'https://server/video.mp4',
      });
      const {view} = await atPosition();
      for (let n = 0; n < 6; n++) {
        await press('right');
      }
      await advance();
      const video = mockVideos[1];
      expect(video.currentTime).toBe(160);
      await press('right');
      await advance();
      expect(video.currentTime).toBe(160);
      await act(async () => {
        video.emit('seeked');
        await flush();
      });
      expect(video.currentTime).toBe(170);
      await act(async () => {
        video.emit('seeked');
        await flush();
      });
      await dispose(view);
    });

    it.each([
      {trimmed: true, mediaTarget: 10},
      {trimmed: false, mediaTarget: 170},
    ])(
      'waits for the reloaded timeline before a queued skip (trimmed=$trimmed)',
      async ({trimmed, mediaTarget}) => {
        const {view} = await atPosition();
        mockPlayEmitsPlaying = false;
        for (let n = 0; n < 6; n++) {
          await press('right');
        }
        await advance();
        expect(mockVideos).toHaveLength(2);
        await press('right_down');
        await advance();
        const video = mockVideos[1];
        expect(video.currentTime).toBe(0);
        await act(async () => {
          if (trimmed) {
            mockShakas[1].settings.onTimelineReady({skippedSeconds: 160});
          } else {
            video.currentTime = 160;
          }
          video.emit('playing');
          await flush();
        });
        expect(video.currentTime).toBe(mediaTarget);
        expect(getStreamUrl).toHaveBeenCalledTimes(2);
        await act(async () => {
          video.emit('seeked');
          await flush();
        });
        await dispose(view);
      },
    );

    it('routes absolute KMC seeks on the movie timeline', async () => {
      const {view, video} = await atPosition();
      const handler = video.setMediaControlFocus.mock.calls[0][1];
      await act(async () => {
        await handler.handleSeek({seconds: 120, nanoseconds: 500000000});
      });
      await advance();
      expect(video.currentTime).toBe(120.5);
      await act(async () => {
        video.emit('seeked');
        await flush();
      });
      await dispose(view);
    });

    it('finishes the item on a long jump into its last seconds', async () => {
      const {view, video} = await atPosition();
      const handler = video.setMediaControlFocus.mock.calls[0][1];
      await act(async () => {
        await handler.handleSeek({seconds: 999, nanoseconds: 0});
      });
      await advance();
      // A transcode can't start a second from the end; no reload is asked for.
      expect(getStreamUrl).toHaveBeenCalledTimes(1);
      expect(reportPlaybackStopped).toHaveBeenCalled();
      expect(video.paused).toBe(true);
      await dispose(view);
    });

    it('recovers a missing seek completion by reloading at the requested target', async () => {
      const {view} = await atPosition();
      await press('right');
      await advance();
      await advance(15000);
      expect(getStreamUrl).toHaveBeenCalledTimes(2);
      expect((getStreamUrl as jest.Mock).mock.calls[1][4]).toBe(110 * 10000000);
      await dispose(view);
    });

    it('discards a delayed seek when the player is unmounted', async () => {
      const {view, video} = await atPosition();
      await press('right');
      await dispose(view);
      await advance();
      expect(video.currentTime).toBe(100);
      expect(getStreamUrl).toHaveBeenCalledTimes(1);
    });
  });

  it('ends stats once after teardown without a second delayed call', async () => {
    jest.useFakeTimers();
    const ended = jest.spyOn(playbackStats, 'endPlayback');
    try {
      const view = mount();
      await start(view);
      ended.mockClear();
      await act(async () => {
        view.unmount();
        await flush();
      });
      expect(ended).toHaveBeenCalledTimes(1);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(5000);
      });
      expect(ended).toHaveBeenCalledTimes(1);
    } finally {
      ended.mockRestore();
      jest.useRealTimers();
    }
  });

  it('ignores duplicate surface creation while a session is playing', async () => {
    const view = mount();
    await start(view);
    await start(view);
    expect(mockVideos).toHaveLength(1);
    await act(async () => {
      view.unmount();
      await flush();
    });
  });
  beforeEach(() => {
    jest.clearAllMocks();
    mockVideos.length = 0;
    mockShakas.length = 0;
    mockPlayEmitsPlaying = true;
    mockLoadGate = undefined;
    (getStreamUrl as jest.Mock).mockResolvedValue({...stream});
    (reportPlaybackStart as jest.Mock).mockResolvedValue(undefined);
    (reportPlaybackStopped as jest.Mock).mockResolvedValue(undefined);
  });

  describe('a start that fails before the first frame', () => {
    const failedSessions = () =>
      (playbackStats.notePlaybackSession as jest.Mock).mock.calls
        .map(([session]) => session)
        .filter((session) => session.failed);
    let noteSession: jest.SpyInstance;
    beforeEach(() => {
      noteSession = jest.spyOn(playbackStats, 'notePlaybackSession');
    });
    afterEach(() => noteSession.mockRestore());

    it('records why the server request failed, without its message', async () => {
      (getStreamUrl as jest.Mock).mockRejectedValue(
        new ServerResponseError(
          'Server request failed 500: /Items/secret-id/PlaybackInfo',
          500,
        ),
      );
      const view = mount();
      await start(view);
      await act(async () => {
        await flush();
      });

      expect(failedSessions()[0]?.lastError).toBe(
        'source=start stage=stream kind=ServerResponseError http=500',
      );
      await act(async () => {
        view.unmount();
        await flush();
      });
    });

    it('keeps the detail of an error event seen during the start', async () => {
      let rejectLoad!: (reason: unknown) => void;
      mockLoadGate = new Promise<void>((_, reject) => {
        rejectLoad = reject;
      });
      const view = mount();
      await act(async () => {
        const starting = view
          .getByTestId('player-video-surface')
          .props.onSurfaceViewCreated('surface');
        await flush();
        mockShakas[0].settings.onError({
          source: 'native',
          code: 7,
          severity: 2,
        });
        rejectLoad({code: 4032, category: 4, severity: 2});
        await starting;
        await flush();
      });

      expect(failedSessions()[0]?.lastError).toBe(
        'source=native code=7 category=? severity=2',
      );
      await act(async () => {
        view.unmount();
        await flush();
      });
    });

    it('records the Shaka code when the stream engine turns the load down', async () => {
      mockLoadGate = Promise.reject({code: 4032, category: 4, severity: 2});
      mockLoadGate.catch(() => undefined);
      const view = mount();
      await start(view);
      await act(async () => {
        await flush();
      });

      expect(failedSessions()[0]?.lastError).toBe(
        'source=shaka code=4032 category=4 severity=2 stage=load',
      );
      await act(async () => {
        view.unmount();
        await flush();
      });
    });
  });

  it('holds video engagement for as long as the player is open', async () => {
    const view = mount();
    await start(view);
    expect(startVideoEngagement).toHaveBeenCalledTimes(1);
    expect(stopVideoEngagement).not.toHaveBeenCalled();

    // Pausing must not release it; a paused movie still belongs to the viewer.
    await act(async () => {
      mockVideos[0].pause();
      await flush();
    });
    expect(stopVideoEngagement).not.toHaveBeenCalled();

    await act(async () => {
      view.unmount();
      await flush();
    });
    expect(stopVideoEngagement).toHaveBeenCalledTimes(1);
  });

  it('releases video engagement once playback finishes, and re-acquires on resume', async () => {
    const view = mount();
    await start(view);
    expect(startVideoEngagement).toHaveBeenCalledTimes(1);
    expect(stopVideoEngagement).not.toHaveBeenCalled();

    // A movie that plays out is nobody's any more: holding engagement here
    // would keep the device awake on the finished frame indefinitely.
    mockVideos[0].currentTime = 1000;
    await act(async () => {
      mockVideos[0].emit('ended');
      await flush();
    });
    expect(stopVideoEngagement).toHaveBeenCalled();

    // Playing again re-acquires it.
    const releases = (stopVideoEngagement as jest.Mock).mock.calls.length;
    await act(async () => {
      mockVideos[0].play();
      await flush();
    });
    expect(startVideoEngagement).toHaveBeenCalledTimes(2);
    expect(stopVideoEngagement).toHaveBeenCalledTimes(releases);

    await act(async () => {
      view.unmount();
      await flush();
    });
  });

  it('cannot load/play or report start after unmount during PlaybackInfo', async () => {
    const pending = deferred<any>();
    (getStreamUrl as jest.Mock).mockReturnValue(pending.promise);
    const view = mount();
    let startup!: Promise<void>;
    await act(async () => {
      startup = view
        .getByTestId('player-video-surface')
        .props.onSurfaceViewCreated('surface');
      await flush();
    });
    expect(getStreamUrl).toHaveBeenCalledTimes(1);
    const signal = (getStreamUrl as jest.Mock).mock.calls[0][5].signal;
    await act(async () => {
      view.unmount();
      await flush();
    });
    expect(signal.aborted).toBe(true);
    await act(async () => {
      pending.resolve({...stream});
      await startup;
      await flush();
    });
    expect(mockVideos[0].deinitialize).toHaveBeenCalledTimes(1);
    expect(mockVideos[0].play).not.toHaveBeenCalled();
    expect(mockShakas).toHaveLength(0);
    expect(reportPlaybackStart).not.toHaveBeenCalled();
  });

  it('releases media even when the stopped report has not completed', async () => {
    const pending = deferred<void>();
    (reportPlaybackStopped as jest.Mock).mockReturnValue(pending.promise);
    const view = mount();
    await start(view);
    await act(async () => {
      view.unmount();
      await flush();
    });
    expect(reportPlaybackStopped).toHaveBeenCalledTimes(1);
    expect(mockShakas[0].unload).toHaveBeenCalledTimes(1);
    expect(mockVideos[0].deinitialize).toHaveBeenCalledTimes(1);
    pending.resolve();
    await flush();
  });

  it('does not turn a reporting failure into a playback failure', async () => {
    (reportPlaybackStart as jest.Mock).mockRejectedValue(new Error('offline'));
    const view = mount();
    await start(view);
    expect(mockVideos[0].play).toHaveBeenCalled();
    expect(promptKind(view)).not.toBe('startupError');
    await act(async () => {
      view.unmount();
      await flush();
    });
  });

  it('recovers a Shaka network failure in a fresh player at the saved position', async () => {
    const view = mount();
    await start(view);
    mockVideos[0].currentTime = 100;
    mockVideos[0].emit('timeupdate');
    await act(async () => {
      mockShakas[0].settings.onError({
        source: 'shaka',
        code: 1002,
        category: 1,
        severity: 2,
      });
      await flush();
    });
    expect(mockVideos).toHaveLength(2);
    expect(mockVideos[0].deinitialize).toHaveBeenCalledTimes(1);
    expect((getStreamUrl as jest.Mock).mock.calls[1][4]).toBe(100 * 10000000);
    expect((getStreamUrl as jest.Mock).mock.calls[1][5].forceTranscode).toBe(
      false,
    );
    expect(mockVideos[1].play).toHaveBeenCalled();
    await act(async () => {
      view.unmount();
      await flush();
    });
  });

  it('treats early native EOF as recovery rather than completion', async () => {
    const view = mount();
    await start(view);
    mockVideos[0].currentTime = 100;
    await act(async () => {
      mockVideos[0].emit('ended');
      await flush();
    });
    expect(mockVideos).toHaveLength(2);
    expect(promptKind(view)).not.toBe('upNext');
    await act(async () => {
      view.unmount();
      await flush();
    });
  });

  it('keeps the options panel open while an audio pick reloads the stream', async () => {
    const audio = (index: number, title: string): any => ({
      id: `audio-${index}`,
      index,
      title,
    });
    (getStreamUrl as jest.Mock).mockImplementation(async () => ({
      ...stream,
      audioTracks: [audio(1, 'English'), audio(2, 'Spanish')],
    }));
    const view = mount();
    await start(view);
    await act(async () => {
      mockRemote({eventType: 'menu'});
    });
    expect(optionsHost(view)).toBeDefined();
    const calls = (getStreamUrl as jest.Mock).mock.calls.length;
    await tap('down');
    await tap('select');
    // The pick asked the server for a new stream, and the panel is still up.
    expect((getStreamUrl as jest.Mock).mock.calls.length).toBe(calls + 1);
    expect(optionsHost(view)).toBeDefined();
    await act(async () => {
      view.unmount();
      await flush();
    });
  });

  // The audio rows of the open pop-up that carry the check mark.
  const checkedRows = (view: ReturnType<typeof mount>) =>
    String(optionsHost(view)?.props.model ?? '')
      .split('\n')
      .filter((line) => line.startsWith('R|1|'));
  const twoAudioTracks = () => {
    const audio = (index: number, title: string): any => ({
      id: `audio-${index}`,
      index,
      title,
    });
    return [audio(1, 'English'), audio(2, 'Spanish')];
  };

  it('moves the audio check mark at once, before the stream is released', async () => {
    (getStreamUrl as jest.Mock).mockImplementation(async () => ({
      ...stream,
      audioTracks: twoAudioTracks(),
    }));
    const view = mount();
    await start(view);
    await act(async () => {
      mockRemote({eventType: 'menu'});
    });
    expect(checkedRows(view)[0]).toContain('English');
    // The release of the old stream has not finished yet.
    const released = deferred<void>();
    (audioPlayback.stop as jest.Mock).mockReturnValueOnce(released.promise);
    let checkedWhileReleasing: string | undefined;
    try {
      await tap('down');
      await tap('select');
      checkedWhileReleasing = checkedRows(view)[0];
    } finally {
      await act(async () => {
        released.resolve();
        await flush();
      });
    }
    expect(checkedWhileReleasing).toContain('Spanish');
    expect(checkedRows(view)[0]).toContain('Spanish');
    await act(async () => {
      view.unmount();
      await flush();
    });
  });

  it('puts the audio pick back and closes the pop-up when the reload fails', async () => {
    let calls = 0;
    (getStreamUrl as jest.Mock).mockImplementation(async () => {
      calls += 1;
      if (calls === 2) {
        throw new Error('offline');
      }
      return {...stream, audioTracks: twoAudioTracks()};
    });
    const view = mount();
    await start(view);
    await act(async () => {
      mockRemote({eventType: 'menu'});
    });
    await tap('down');
    await tap('select');
    expect((getStreamUrl as jest.Mock).mock.calls).toHaveLength(2);
    // The error prompt is up, with no pop-up left open under it.
    expect(promptKind(view)).toBe('startupError');
    expect(optionsHost(view)).toBeUndefined();

    // Retry asks for the track that played before the failed pick. The
    // pick's Select was never released, so wait out its repeat window.
    await new Promise((resolve) => setTimeout(resolve, 900));
    await tap('select');
    expect((getStreamUrl as jest.Mock).mock.calls).toHaveLength(3);
    expect((getStreamUrl as jest.Mock).mock.calls[2][5].audioStreamIndex).toBe(
      1,
    );
    await act(async () => {
      mockRemote({eventType: 'menu'});
    });
    expect(checkedRows(view)[0]).toContain('English');
    await act(async () => {
      view.unmount();
      await flush();
    });
  });

  it('removes subtitle-only conversion when selecting Off', async () => {
    const track: any = {
      id: 'sub',
      index: 2,
      title: 'English',
      burnInRequired: true,
    };
    (getStreamUrl as jest.Mock).mockImplementation(async (...args) => ({
      ...stream,
      subtitleTracks: [track],
      subtitleStreamIndex: args[5].subtitleStreamIndex,
      subtitleBurnIn: args[5].subtitleStreamIndex !== undefined,
    }));
    const view = mount();
    await start(view);
    await act(async () => {
      mockRemote({eventType: 'menu'});
    });
    // Menu opens on Audio; Right moves to Subtitles, Down to the track.
    await tap('right');
    await tap('down');
    await tap('select');
    expect((getStreamUrl as jest.Mock).mock.calls[1][5].forceTranscode).toBe(
      true,
    );
    // The reload leaves the pop-up open on the picked track; Up moves to Off.
    expect(optionsHost(view)).toBeDefined();
    await tap('up');
    await tap('select');
    expect((getStreamUrl as jest.Mock).mock.calls[2][5].forceTranscode).toBe(
      false,
    );
    await act(async () => {
      view.unmount();
      await flush();
    });
  });

  it('renegotiates a lower bitrate at the current playback position', async () => {
    const view = mount();
    await start(view);
    await act(async () => {
      mockVideos[0].currentTime = 100;
      mockVideos[0].emit('timeupdate');
    });
    for (const key of ['up', 'down', 'right', 'right', 'right', 'select']) {
      await tap(key);
    }
    expect(optionsHost(view)?.props.model).toContain('2 Mbps');
    await tap('down');
    await tap('select');
    const calls = (getStreamUrl as jest.Mock).mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[1][4]).toBe(100 * 10000000);
    expect(calls[1][5].maxStreamingBitrate).toBe(20000000);
    expect(optionsHost(view)).toBeUndefined();
    await act(async () => {
      view.unmount();
      await flush();
    });
  }, 15000);

  it('moves focus from the seek bar to Play/Pause on Down', async () => {
    const view = mount();
    await start(view);
    const press = async (eventType: string) => {
      await new Promise((resolve) => setTimeout(resolve, 400));
      await act(async () => {
        mockRemote({eventType, eventKeyAction: 0});
        mockRemote({eventType, eventKeyAction: 1});
        await flush();
      });
    };
    await press('up');
    expect(controlsShown(view)).toBe(true);
    const buttonsHost = () => hostWith(view, 'seekStepSec');
    expect(buttonsHost()?.props.focusIndex).toBe(-1);
    await press('down');
    expect(buttonsHost()?.props.focusIndex).toBeGreaterThanOrEqual(0);
    await act(async () => {
      view.unmount();
      await flush();
    });
  });

  it('switches a text subtitle track in place, without a new stream', async () => {
    // Issue #20: the app draws text cues itself, so choosing one changes no
    // part of the stream the server is sending.
    const track: any = {
      id: 'sub',
      index: 2,
      title: 'English',
      burnInRequired: false,
      deliveryUrl: 'https://example.test/Subtitles/2/Stream.vtt',
    };
    (getStreamUrl as jest.Mock).mockImplementation(async () => ({
      ...stream,
      subtitleTracks: [track],
      subtitleStreamIndex: undefined,
      subtitleBurnIn: false,
    }));
    const view = mount();
    await start(view);
    const callsAfterStart = (getStreamUrl as jest.Mock).mock.calls.length;
    await act(async () => {
      mockRemote({eventType: 'menu'});
    });
    await tap('right');
    await tap('down');
    await tap('select');
    expect((getStreamUrl as jest.Mock).mock.calls).toHaveLength(
      callsAfterStart,
    );
    expect(mockVideos).toHaveLength(1);
    await act(async () => {
      view.unmount();
      await flush();
    });
  });

  it('does nothing when the checked audio row is picked again', async () => {
    (getStreamUrl as jest.Mock).mockImplementation(async () => ({
      ...stream,
      audioTracks: twoAudioTracks(),
    }));
    const view = mount();
    await start(view);
    await act(async () => {
      mockRemote({eventType: 'menu'});
    });
    // The pop-up opens on the checked row, the track already playing.
    expect(checkedRows(view)[0]).toContain('English');
    const calls = (getStreamUrl as jest.Mock).mock.calls.length;
    const stops = (audioPlayback.stop as jest.Mock).mock.calls.length;
    await tap('select');
    expect((getStreamUrl as jest.Mock).mock.calls).toHaveLength(calls);
    expect((audioPlayback.stop as jest.Mock).mock.calls).toHaveLength(stops);
    expect(mockVideos).toHaveLength(1);
    expect(optionsHost(view)).toBeDefined();
    await act(async () => {
      view.unmount();
      await flush();
    });
  });

  it('does nothing when the active subtitle row is picked again', async () => {
    // A burn-in track: picking it again would otherwise convert the stream
    // a second time.
    const track: any = {
      id: 'sub',
      index: 2,
      title: 'English',
      burnInRequired: true,
    };
    (getStreamUrl as jest.Mock).mockImplementation(async () => ({
      ...stream,
      subtitleTracks: [track],
      subtitleStreamIndex: 2,
      subtitleBurnIn: true,
    }));
    const view = mount();
    await start(view);
    await act(async () => {
      mockRemote({eventType: 'menu'});
    });
    const calls = (getStreamUrl as jest.Mock).mock.calls.length;
    // Right lands on the Subtitles column's checked row, the active track.
    await tap('right');
    await tap('select');
    expect((getStreamUrl as jest.Mock).mock.calls).toHaveLength(calls);
    expect(mockVideos).toHaveLength(1);
    await act(async () => {
      view.unmount();
      await flush();
    });
  });

  it('does nothing when Off is picked while subtitles are already off', async () => {
    const track: any = {
      id: 'sub',
      index: 2,
      title: 'English',
      burnInRequired: true,
    };
    (getStreamUrl as jest.Mock).mockImplementation(async () => ({
      ...stream,
      subtitleTracks: [track],
      subtitleStreamIndex: undefined,
      subtitleBurnIn: false,
    }));
    const view = mount();
    await start(view);
    await act(async () => {
      mockRemote({eventType: 'menu'});
    });
    const calls = (getStreamUrl as jest.Mock).mock.calls.length;
    const progress = (reportPlaybackProgress as jest.Mock).mock.calls.length;
    // Right lands on Off, the checked row.
    await tap('right');
    await tap('select');
    expect((getStreamUrl as jest.Mock).mock.calls).toHaveLength(calls);
    expect((reportPlaybackProgress as jest.Mock).mock.calls).toHaveLength(
      progress,
    );
    await act(async () => {
      view.unmount();
      await flush();
    });
  });

  it('releases on background and navigates only once if the surface also disappears', async () => {
    const onBack = jest.fn();
    const view = render(
      <PlayerScreen
        accessToken="token"
        item={item}
        serverUrl="https://server"
        onBack={onBack}
      />,
    );
    await start(view);
    await act(async () => {
      mockAppState('background');
      view
        .getByTestId('player-video-surface')
        .props.onSurfaceViewDestroyed('surface');
      await flush();
    });
    expect(mockVideos[0].deinitializeSync).toHaveBeenCalledTimes(1);
    expect(onBack).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it('releases the decoder on background before anything is awaited', async () => {
    const view = mount();
    await start(view);
    const order: string[] = [];
    mockVideos[0].deinitializeSync.mockImplementation(() => {
      order.push('deinitializeSync');
      return 'success';
    });
    mockShakas[0].unload.mockImplementation(async () => {
      order.push('unload');
    });
    act(() => {
      mockAppState('background');
    });
    // No flush: JS may never run again after the background switch.
    expect(mockVideos[0].deinitializeSync).toHaveBeenCalledTimes(1);
    await act(async () => {
      await flush();
    });
    expect(order).toEqual(['deinitializeSync', 'unload']);
    expect(mockVideos[0].deinitialize).not.toHaveBeenCalled();
    view.unmount();
  });

  it('leaves the player on background without waiting for the release', async () => {
    const onBack = jest.fn();
    const view = render(
      <PlayerScreen
        accessToken="token"
        item={item}
        serverUrl="https://server"
        onBack={onBack}
      />,
    );
    await start(view);
    // An unload still running must not keep the player screen mounted.
    const unload = deferred<void>();
    mockShakas[0].unload.mockImplementation(() => unload.promise);
    act(() => {
      mockAppState('background');
    });
    expect(onBack).toHaveBeenCalledTimes(1);
    (releaseFreedMemory as jest.Mock).mockClear();
    await act(async () => {
      unload.resolve();
      await flush();
    });
    // Once released, what the player freed goes back to the system.
    expect(releaseFreedMemory).toHaveBeenCalled();
    view.unmount();
  });

  it('releases the decoder first when the viewer leaves the player', async () => {
    const onBack = jest.fn();
    const view = render(
      <PlayerScreen
        accessToken="token"
        item={item}
        serverUrl="https://server"
        onBack={onBack}
      />,
    );
    await start(view);
    const order: string[] = [];
    mockVideos[0].deinitializeSync.mockImplementation(() => {
      order.push('deinitializeSync');
      return 'success';
    });
    mockShakas[0].unload.mockImplementation(async () => {
      order.push('unload');
    });
    (releaseFreedMemory as jest.Mock).mockClear();
    // Back first hides the controls, then asks to confirm. Presses closer
    // than 350 ms apart collapse into one, so each waits that out.
    for (let press = 0; press < 4 && !onBack.mock.calls.length; press += 1) {
      await new Promise((resolve) => setTimeout(resolve, 400));
      if (promptKind(view) === 'exitConfirm') {
        // Stay is first; Right then Select leaves.
        await tap('right');
        await tap('select');
        break;
      }
      await act(async () => {
        mockRemote({eventType: 'back'});
        await flush();
      });
    }
    // Amazon's documented order, the same as the background switch.
    expect(order).toEqual(['deinitializeSync', 'unload']);
    expect(mockVideos[0].deinitialize).not.toHaveBeenCalled();
    expect(releaseFreedMemory).toHaveBeenCalled();
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(
      (releaseFreedMemory as jest.Mock).mock.invocationCallOrder[0],
    ).toBeLessThan(onBack.mock.invocationCallOrder[0]);
    await act(async () => {
      view.unmount();
      await flush();
    });
    // The unmount's own stop must not release a second time.
    expect(mockVideos[0].deinitializeSync).toHaveBeenCalledTimes(1);
  });

  it('reports the stop on background while a load is still running', async () => {
    const load = deferred<void>();
    mockLoadGate = load.promise;
    const view = mount();
    // The surface callback waits for the load, so it is not awaited here.
    let started!: Promise<void>;
    await act(async () => {
      started = view
        .getByTestId('player-video-surface')
        .props.onSurfaceViewCreated('surface');
      await flush();
    });
    expect(mockShakas[0].load).toHaveBeenCalled();
    await act(async () => {
      mockAppState('background');
      await flush();
    });
    expect(reportPlaybackStopped).toHaveBeenCalledTimes(1);
    // Vega OS ends a backgrounded app that still holds a decoder, so the
    // release does not wait for the load.
    expect(mockVideos[0].deinitializeSync).toHaveBeenCalledTimes(1);
    await act(async () => {
      load.resolve();
      await Promise.resolve(started).catch(() => undefined);
      await flush();
    });
    expect(reportPlaybackStopped).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it('pauses on a lost connection and restarts from the same point on Retry', async () => {
    jest.useFakeTimers();
    try {
      const view = mount();
      await start(view);
      const video = mockVideos[0];
      await act(async () => {
        video.currentTime = 300;
        video.emit('timeupdate');
        await flush();
      });
      expect(video.paused).toBe(false);

      await act(async () => {
        mockNetListener?.({isConnected: false});
        jest.advanceTimersByTime(3000);
        await flush();
      });
      expect(promptKind(view)).toBe('connectionLost');
      expect(video.paused).toBe(true);

      mockNetRefresh.mockResolvedValueOnce({isConnected: false});
      await act(async () => {
        mockRemote({eventType: 'select', eventKeyAction: 0});
        mockRemote({eventType: 'select', eventKeyAction: 1});
        await flush();
      });
      expect(hostWith(view, 'progressMs')?.props.model).toContain(
        t('connection.stillOffline'),
      );
      expect(getStreamUrl).toHaveBeenCalledTimes(1);

      await act(async () => {
        // Past the 350 ms same-key dedupe.
        const later = Date.now() + 400;
        jest.spyOn(Date, 'now').mockReturnValue(later);
        mockRemote({eventType: 'select', eventKeyAction: 0});
        await flush();
        (Date.now as jest.Mock).mockRestore();
      });
      expect(promptKind(view)).not.toBe('connectionLost');
      expect(getStreamUrl).toHaveBeenCalledTimes(2);
      expect((getStreamUrl as jest.Mock).mock.calls[1][4]).toBe(300 * 10000000);
      await act(async () => {
        view.unmount();
        await flush();
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it('lets go of a destroyed surface at once, before the release that waits', async () => {
    const view = render(
      <PlayerScreen
        accessToken="token"
        item={item}
        serverUrl="https://server"
      />,
    );
    await start(view);
    const video = mockVideos[0];
    act(() => {
      view
        .getByTestId('player-video-surface')
        .props.onSurfaceViewDestroyed('surface');
    });
    // Synchronous: nothing queued has run yet.
    expect(video.clearSurfaceHandle).toHaveBeenCalledWith('surface');
    expect(video.deinitialize).not.toHaveBeenCalled();
    await act(async () => {
      await flush();
    });
    expect(video.clearSurfaceHandle).toHaveBeenCalledTimes(1);
    expect(video.deinitialize).toHaveBeenCalledTimes(1);
    expect(video.clearSurfaceHandle.mock.invocationCallOrder[0]).toBeLessThan(
      video.pause.mock.invocationCallOrder.at(-1),
    );
    view.unmount();
  });

  it('clears the surface before pausing when playback is closed', async () => {
    const view = render(
      <PlayerScreen
        accessToken="token"
        item={item}
        serverUrl="https://server"
      />,
    );
    await start(view);
    const video = mockVideos[0];
    video.pause.mockClear();
    await act(async () => {
      view.unmount();
      await flush();
    });
    expect(video.clearSurfaceHandle).toHaveBeenCalledTimes(1);
    expect(video.clearSurfaceHandle.mock.invocationCallOrder[0]).toBeLessThan(
      video.pause.mock.invocationCallOrder[0],
    );
    expect(video.deinitialize).toHaveBeenCalledTimes(1);
  });

  describe('subtitle presentation and controls', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    const advance = async (milliseconds = 5000) => {
      await act(async () => {
        jest.advanceTimersByTime(milliseconds);
        await flush();
      });
    };
    const dispose = async (view: ReturnType<typeof mount>) => {
      await act(async () => {
        view.unmount();
        await flush();
      });
    };

    it('renders readable subtitle text over the video without a background box', () => {
      const positionStore = createPositionStore(10);
      const cues = [
        {startTime: 10, endTime: 15, text: 'First line\nSecond line'},
      ];
      const view = render(
        <ExternalSubtitleOverlay cues={cues} positionStore={positionStore} />,
      );
      const textStyle = StyleSheet.flatten(
        view.getByText('First line\nSecond line').props.style,
      );
      expect(textStyle.backgroundColor).toBe('transparent');
      expect(textStyle.color).toBe('#FFFFFF');
      expect(textStyle.textShadowColor).toBe('#000000');
      expect(textStyle.textShadowRadius).toBeGreaterThan(0);
      const normalBottom = StyleSheet.flatten(
        view.getByTestId('player-external-subtitle').props.style,
      ).bottom;
      view.update(
        <ExternalSubtitleOverlay
          cues={cues}
          positionStore={positionStore}
          controlsVisible
        />,
      );
      expect(
        StyleSheet.flatten(
          view.getByTestId('player-external-subtitle').props.style,
        ).bottom,
      ).toBeGreaterThan(normalBottom);
      view.update(
        <ExternalSubtitleOverlay
          cues={cues}
          positionStore={positionStore}
          appearance="background"
        />,
      );
      expect(
        StyleSheet.flatten(
          view.getByText('First line\nSecond line').props.style,
        ).backgroundColor,
      ).toBe('rgba(0,0,0,0.78)');
      act(() => positionStore.set(16));
      expect(view.queryByTestId('player-external-subtitle')).toBeNull();
      view.unmount();
    });

    it('draws cues at the chosen size and color', () => {
      const positionStore = createPositionStore(10);
      const cues = [
        {startTime: 10, endTime: 15, text: 'First line\nSecond line'},
      ];
      const view = render(
        <ExternalSubtitleOverlay
          cues={cues}
          positionStore={positionStore}
          size="large"
          color="yellow"
        />,
      );
      const style = StyleSheet.flatten(
        view.getByText('First line\nSecond line').props.style,
      );
      expect(style.fontSize).toBe(19);
      expect(style.color).toBe('#FFE600');
      view.unmount();
    });

    it.each(['shadow', 'background'] as const)(
      'loads the saved %s appearance and keeps cues updating after controls hide',
      async (appearance) => {
        (getUserPreferences as jest.Mock).mockResolvedValueOnce({
          nextEpisodeAutoplay: false,
          nextEpisodeCountdownSeconds: 15,
          skipIntroCredits: 'ask',
          subtitleAppearance: appearance,
        });
        const previousFetch = global.fetch;
        global.fetch = jest.fn().mockResolvedValue({
          ok: true,
          text: async () =>
            'WEBVTT\n\n00:00:00.000 --> 00:00:10.000\nFirst subtitle\n\n00:00:10.000 --> 00:00:20.000\nNext subtitle',
        });
        (getStreamUrl as jest.Mock).mockResolvedValue({
          ...stream,
          subtitleStreamIndex: 2,
          subtitleTracks: [
            {
              index: 2,
              deliveryUrl: 'https://server/subtitles.vtt',
              burnInRequired: false,
            },
          ],
        });
        const view = mount();
        try {
          await start(view);
          expect(
            StyleSheet.flatten(view.getByText('First subtitle').props.style)
              .backgroundColor,
          ).toBe(appearance === 'shadow' ? 'transparent' : 'rgba(0,0,0,0.78)');
          const raisedBottom = StyleSheet.flatten(
            view.getByTestId('player-external-subtitle').props.style,
          ).bottom;
          await advance();
          expect(controlsShown(view)).toBe(false);
          expect(view.getByText('First subtitle')).toBeTruthy();
          expect(
            StyleSheet.flatten(
              view.getByTestId('player-external-subtitle').props.style,
            ).bottom,
          ).toBeLessThan(raisedBottom);
          await act(async () => {
            mockVideos[0].currentTime = 12;
            mockVideos[0].emit('timeupdate');
          });
          expect(view.getByText('Next subtitle')).toBeTruthy();
          expect(controlsShown(view)).toBe(false);
        } finally {
          await dispose(view);
          global.fetch = previousFetch;
        }
      },
    );

    it('keeps controls visible while paused, then hides after playback resumes', async () => {
      const view = mount();
      await start(view);
      await advance();
      expect(controlsShown(view)).toBe(false);
      await act(async () => {
        mockVideos[0].pause();
      });
      await advance(6000);
      expect(controlsShown(view)).toBe(true);
      await act(async () => {
        mockVideos[0].play();
      });
      await advance();
      expect(controlsShown(view)).toBe(false);
      await dispose(view);
    });

    it.each(['waiting', 'stalled'])(
      'rearms hiding after %s ends with progress but no playing event',
      async (event) => {
        const view = mount();
        await start(view);
        await advance();
        await act(async () => {
          mockVideos[0].emit(event);
        });
        await advance(6000);
        expect(controlsShown(view)).toBe(true);
        for (let seconds = 1; seconds <= 5; seconds++) {
          await act(async () => {
            mockVideos[0].currentTime = seconds;
            mockVideos[0].emit('timeupdate');
          });
          await advance(1000);
        }
        expect(controlsShown(view)).toBe(false);
        await dispose(view);
      },
    );

    it('uses playback state when the native paused getter lags behind playing', async () => {
      const view = mount();
      await start(view);
      // No pause event: the getter alone is stale, playback is still active.
      mockVideos[0].paused = true;
      await advance();
      expect(controlsShown(view)).toBe(false);
      await dispose(view);
    });

    it('pins settings until closed, then restarts the hide timer', async () => {
      const view = mount();
      await start(view);
      await act(async () => {
        mockRemote({eventType: 'menu'});
      });
      await advance(6000);
      expect(controlsShown(view)).toBe(true);
      await act(async () => {
        mockRemote({eventType: 'back'});
      });
      await advance();
      expect(controlsShown(view)).toBe(false);
      await dispose(view);
    });
  });
  describe('sleep timer', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => {
      setSleepTimer(null);
      jest.useRealTimers();
    });

    const settle = async (ms = 0) => {
      await act(async () => {
        jest.advanceTimersByTime(ms);
        await flush();
      });
    };

    it('pauses, reports the stop, and resumes from the same point on Select', async () => {
      const counted = (recordPlayback as jest.Mock).mock.calls.length;
      const view = mount();
      await start(view);
      const video = mockVideos[0];
      await act(async () => {
        video.currentTime = 600;
        video.emit('timeupdate');
      });
      await act(async () => setSleepTimer(15));
      await settle(15 * 60_000);

      expect(video.paused).toBe(true);
      expect(reportPlaybackStopped).toHaveBeenCalledTimes(1);
      expect(promptKind(view)).toBe('sleeping');
      expect(getSleepTimer()).toBeNull();
      // The frozen test clock reads as a stall, so a recovery load is under
      // way when the timer runs out. It must land paused and unreported.
      const starts = (reportPlaybackStart as jest.Mock).mock.calls.length;
      await settle(5000);
      expect(mockVideos[mockVideos.length - 1].paused).toBe(true);
      expect(reportPlaybackStart).toHaveBeenCalledTimes(starts);
      const loads = (getStreamUrl as jest.Mock).mock.calls.length;

      await act(async () => {
        mockRemote({eventType: 'select'});
        await flush();
      });
      await settle();
      expect(promptKind(view)).not.toBe('sleeping');
      expect(getStreamUrl).toHaveBeenCalledTimes(loads + 1);
      expect((getStreamUrl as jest.Mock).mock.calls[loads][4]).toBe(
        600 * 10000000,
      );
      // One press is enough: the new session plays, it does not keep the
      // sleep pause.
      expect(mockVideos[mockVideos.length - 1].paused).toBe(false);
      // Reloads and the new session after waking are still one playback.
      expect(recordPlayback).toHaveBeenCalledTimes(counted + 1);
      await act(async () => {
        view.unmount();
        await flush();
      });
    });

    it('starts a new session when Alexa plays the paused video', async () => {
      const view = mount();
      await start(view);
      await act(async () => setSleepTimer(15));
      await settle(15 * 60_000);
      const loads = (getStreamUrl as jest.Mock).mock.calls.length;

      await act(async () => {
        mockVideos[mockVideos.length - 1].play();
        await flush();
      });
      await settle();
      expect(promptKind(view)).not.toBe('sleeping');
      expect(getStreamUrl).toHaveBeenCalledTimes(loads + 1);
      await act(async () => {
        view.unmount();
        await flush();
      });
    });

    it('holds at the end of the video for an end-of-episode timer', async () => {
      const view = mount();
      await start(view);
      await act(async () => setSleepTimer('endOfItem'));
      mockVideos[0].currentTime = 1000;
      await act(async () => {
        mockVideos[0].emit('ended');
        await flush();
      });
      expect(promptKind(view)).toBe('sleeping');
      expect(getSleepTimer()).toBeNull();
      await act(async () => {
        view.unmount();
        await flush();
      });
    });

    it('holds at the end when the stream freezes in its last seconds', async () => {
      const view = mount();
      await start(view);
      await act(async () => setSleepTimer('endOfItem'));
      const video = mockVideos[0];
      await act(async () => {
        video.currentTime = 999.4;
        video.emit('timeupdate');
      });
      // No `ended` arrives; two checks with no progress are enough.
      await settle(6000);
      expect(promptKind(view)).toBe('sleeping');
      expect(getSleepTimer()).toBeNull();
      expect(mockVideos).toHaveLength(1);
      await act(async () => {
        view.unmount();
        await flush();
      });
    });

    it('finishes instead of reloading on a stall shortly before the end', async () => {
      const view = mount();
      await start(view);
      await act(async () => setSleepTimer('endOfItem'));
      const video = mockVideos[0];
      await act(async () => {
        video.currentTime = 995;
        video.emit('timeupdate');
      });
      await settle(40_000);
      expect(promptKind(view)).toBe('sleeping');
      expect(mockVideos).toHaveLength(1);
      await act(async () => {
        view.unmount();
        await flush();
      });
    });

    it('wakes with Play even when the timer ran out on the startup error screen', async () => {
      (getStreamUrl as jest.Mock).mockRejectedValueOnce(new Error('offline'));
      const view = mount();
      await start(view);
      expect(promptKind(view)).toBe('startupError');
      // The failed session released its media, so there is no video to pause.
      await act(async () => setSleepTimer(15));
      await settle(15 * 60_000);
      expect(promptKind(view)).toBe('sleeping');
      const loads = (getStreamUrl as jest.Mock).mock.calls.length;

      await act(async () => {
        mockRemote({eventType: 'select'});
        await flush();
      });
      await settle();
      expect(promptKind(view)).not.toBe('sleeping');
      expect(getStreamUrl).toHaveBeenCalledTimes(loads + 1);
      await act(async () => {
        view.unmount();
        await flush();
      });
    });

    it('drops the timer when the viewer leaves the player', async () => {
      const view = mount();
      await start(view);
      await act(async () => setSleepTimer(30));
      await act(async () => {
        view.unmount();
        await flush();
      });
      expect(getSleepTimer()).toBeNull();
    });
  });
});

describe('PlayerScreen startup error keys', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockVideos.length = 0;
    mockShakas.length = 0;
    mockPlayEmitsPlaying = true;
    mockLoadGate = undefined;
    (getStreamUrl as jest.Mock).mockRejectedValueOnce(new Error('offline'));
  });

  it('leaves on the first Back, like the panel’s own Back button', async () => {
    const onBack = jest.fn();
    const view = render(
      <PlayerScreen
        accessToken="token"
        item={item}
        onBack={onBack}
        serverUrl="https://server"
      />,
    );
    await start(view);
    expect(promptKind(view)).toBe('startupError');

    await act(async () => {
      mockRemote({eventType: 'back'});
      await flush();
    });
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(promptKind(view)).not.toBe('exitConfirm');
    await act(async () => {
      view.unmount();
      await flush();
    });
  });
});

/**
 * The one flow 1.6.0 shipped broken: a video reaches its end, the countdown
 * runs, and exactly one next episode starts. Both end signals (the native
 * `ended` and the stall detector) feed the same finish, and neither may start
 * a second countdown or a second handoff.
 */
describe('PlayerScreen next episode', () => {
  const episode: any = {
    id: 'ep-1',
    name: 'Episode 1',
    type: 'Episode',
    seriesId: 'series-1',
    parentId: 'season-1',
    indexNumber: 1,
    parentIndexNumber: 1,
    runTimeTicks: 1000 * 10000000,
  };
  const next: any = {...episode, id: 'ep-2', name: 'Episode 2', indexNumber: 2};

  const settle = async (ms = 0) => {
    await act(async () => {
      jest.advanceTimersByTime(ms);
      await flush();
    });
  };

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockVideos.length = 0;
    mockShakas.length = 0;
    mockPlayEmitsPlaying = true;
    mockLoadGate = undefined;
    (getStreamUrl as jest.Mock).mockResolvedValue({...stream, itemId: 'ep-1'});
    (reportPlaybackStart as jest.Mock).mockResolvedValue(undefined);
    (reportPlaybackStopped as jest.Mock).mockResolvedValue(undefined);
    (getAdjacentEpisodes as jest.Mock).mockResolvedValue([episode, next]);
    (getUserPreferences as jest.Mock).mockResolvedValueOnce({
      nextEpisodeAutoplay: true,
      nextEpisodeCountdownSeconds: 10,
      skipIntroCredits: 'ignore',
      stillWatchingAfterEpisodes: 3,
      subtitleAppearance: 'shadow',
    });
  });

  afterEach(() => {
    (getAdjacentEpisodes as jest.Mock).mockResolvedValue([]);
    jest.useRealTimers();
  });

  const mountEpisode = (onPlayNext: jest.Mock) =>
    render(
      <PlayerScreen
        accessToken="token"
        item={episode}
        onPlayNext={onPlayNext}
        serverUrl="https://server"
        userId="user-1"
      />,
    );

  it('counts down once and hands off exactly one episode, whichever end fires', async () => {
    const onPlayNext = jest.fn();
    const mountedAt = Date.now();
    const view = mountEpisode(onPlayNext);
    await start(view);
    await settle();
    const video = mockVideos[0];

    video.currentTime = 1000;
    await act(async () => {
      video.emit('ended');
      await flush();
    });
    expect(promptKind(view)).toBe('upNext');
    expect(hostWith(view, 'progressMs')?.props.progressMs).toBeGreaterThan(0);
    expect(reportPlaybackStopped).toHaveBeenCalledTimes(1);

    // Vega fires `ended` twice, and the stall check keeps running: neither
    // may restart the countdown or report a second stop.
    await act(async () => {
      video.emit('ended');
      await flush();
    });
    await settle(3000);
    expect(reportPlaybackStopped).toHaveBeenCalledTimes(1);
    expect(onPlayNext).not.toHaveBeenCalled();

    await settle(7000);
    await settle();
    expect(onPlayNext).toHaveBeenCalledTimes(1);
    // An automatic hand-off passes on when the viewer last chose to play.
    expect(onPlayNext).toHaveBeenCalledWith(
      expect.objectContaining({id: 'ep-2'}),
      {automatic: true, unattendedSinceMs: mountedAt},
    );

    await settle(30_000);
    expect(onPlayNext).toHaveBeenCalledTimes(1);
    await act(async () => {
      view.unmount();
      await flush();
    });
  });

  it('passes on the unattended stretch it was handed', async () => {
    const onPlayNext = jest.fn();
    const view = render(
      <PlayerScreen
        accessToken="token"
        item={episode}
        onPlayNext={onPlayNext}
        serverUrl="https://server"
        unattendedSinceMs={12_345}
        userId="user-1"
      />,
    );
    await start(view);
    await settle();
    mockVideos[0].currentTime = 1000;
    await act(async () => {
      mockVideos[0].emit('ended');
      await flush();
    });
    await settle(10_000);
    await settle();
    expect(onPlayNext).toHaveBeenCalledWith(
      expect.objectContaining({id: 'ep-2'}),
      {automatic: true, unattendedSinceMs: 12_345},
    );
    await act(async () => {
      view.unmount();
      await flush();
    });
  });

  const press = async (eventType: string) => {
    await act(async () => {
      mockRemote({eventType});
      await flush();
    });
    // Repeats of one key inside 350 ms are dropped as duplicates.
    await settle(400);
  };

  it('no longer plays the next episode with Down', async () => {
    // Next episode is a button on the new controls; Down only moves focus.
    const onPlayNext = jest.fn();
    const view = mountEpisode(onPlayNext);
    await start(view);
    await settle();
    await settle(10_000);

    await press('down');
    await press('down');
    await press('down');
    await settle();
    expect(onPlayNext).not.toHaveBeenCalled();
    await act(async () => {
      view.unmount();
      await flush();
    });
  });

  it('offers no next episode on the last one, and Down does nothing', async () => {
    (getAdjacentEpisodes as jest.Mock).mockResolvedValue([episode]);
    const onPlayNext = jest.fn();
    const view = mountEpisode(onPlayNext);
    await start(view);
    await settle();
    await press('down');
    await press('down');
    await settle();
    expect(view.queryByTestId('player-next-episode-hint')).toBeNull();
    expect(onPlayNext).not.toHaveBeenCalled();
    await act(async () => {
      view.unmount();
      await flush();
    });
  });

  it('asks instead of counting down once the still-watching run is reached', async () => {
    const onPlayNext = jest.fn();
    const view = render(
      <PlayerScreen
        accessToken="token"
        consecutiveAutoAdvances={2}
        item={episode}
        onPlayNext={onPlayNext}
        serverUrl="https://server"
        userId="user-1"
      />,
    );
    await start(view);
    await settle();

    mockVideos[0].currentTime = 1000;
    await act(async () => {
      mockVideos[0].emit('ended');
      await flush();
    });
    expect(promptKind(view)).toBe('upNext');
    // Asking, not counting down: no draining line.
    expect(hostWith(view, 'progressMs')?.props.progressMs).toBe(0);
    await settle(60_000);
    expect(onPlayNext).not.toHaveBeenCalled();

    await act(async () => {
      mockRemote({eventType: 'select', eventKeyAction: 0});
      await flush();
    });
    await settle();
    expect(onPlayNext).toHaveBeenCalledTimes(1);
    expect(onPlayNext).toHaveBeenCalledWith(
      expect.objectContaining({id: 'ep-2'}),
      {automatic: false},
    );
    await act(async () => {
      view.unmount();
      await flush();
    });
  });
});

/**
 * A film picked from a page plays on into the next film in that page's
 * order, under the same autoplay preference and Up next prompt as episodes.
 */
describe('PlayerScreen next film in a play order', () => {
  const film: any = {
    id: 'film-1',
    name: 'Sample Film',
    type: 'Movie',
    runTimeTicks: 1000 * 10000000,
  };
  const nextFilm: any = {...film, id: 'film-2', name: 'Sample Film 2'};

  const settle = async (ms = 0) => {
    await act(async () => {
      jest.advanceTimersByTime(ms);
      await flush();
    });
  };

  const prefs = (nextEpisodeAutoplay: boolean) => ({
    nextEpisodeAutoplay,
    nextEpisodeCountdownSeconds: 10,
    skipIntroCredits: 'ignore',
    stillWatchingAfterEpisodes: 3,
    subtitleAppearance: 'shadow',
  });

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockVideos.length = 0;
    mockShakas.length = 0;
    mockPlayEmitsPlaying = true;
    mockLoadGate = undefined;
    (getStreamUrl as jest.Mock).mockResolvedValue({
      ...stream,
      itemId: 'film-1',
    });
    (reportPlaybackStart as jest.Mock).mockResolvedValue(undefined);
    (reportPlaybackStopped as jest.Mock).mockResolvedValue(undefined);
    (getItemDetails as jest.Mock).mockResolvedValue(nextFilm);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const mountFilm = (onPlayNext: jest.Mock) =>
    render(
      <PlayerScreen
        accessToken="token"
        item={film}
        onPlayNext={onPlayNext}
        playOrder={{ids: ['film-1', 'film-2']}}
        serverUrl="https://server"
        userId="user-1"
      />,
    );

  const end = async () => {
    mockVideos[0].currentTime = 1000;
    await act(async () => {
      mockVideos[0].emit('ended');
      await flush();
    });
  };

  it('counts down and plays the next film with autoplay on', async () => {
    (getUserPreferences as jest.Mock).mockResolvedValueOnce(prefs(true));
    const onPlayNext = jest.fn();
    const view = mountFilm(onPlayNext);
    await start(view);
    await settle();

    await end();
    expect(promptKind(view)).toBe('upNext');
    await settle(10_000);
    await settle();
    expect(onPlayNext).toHaveBeenCalledTimes(1);
    expect(onPlayNext).toHaveBeenCalledWith(
      expect.objectContaining({id: 'film-2'}),
      expect.objectContaining({automatic: true}),
    );
    await act(async () => {
      view.unmount();
      await flush();
    });
  });

  it('asks with the Up next prompt when autoplay is off', async () => {
    (getUserPreferences as jest.Mock).mockResolvedValueOnce(prefs(false));
    const onPlayNext = jest.fn();
    const view = mountFilm(onPlayNext);
    await start(view);
    await settle();

    await end();
    expect(promptKind(view)).toBe('upNext');
    // Asking, not counting down: no draining line, and nothing plays.
    expect(hostWith(view, 'progressMs')?.props.progressMs).toBe(0);
    await settle(30_000);
    expect(onPlayNext).not.toHaveBeenCalled();
    expect(promptKind(view)).toBe('upNext');
    await act(async () => {
      view.unmount();
      await flush();
    });
  });
});
