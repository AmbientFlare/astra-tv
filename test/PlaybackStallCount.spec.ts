jest.mock('../src/services/syncPlay', () => ({
  syncPlay: {notifyPlayerPlaying: jest.fn(), notifyPlayerBuffering: jest.fn()},
}));

import {attachPlaybackEvents} from '../src/screens/PlayerScreen/attachPlaybackEvents';
import {getTraces, resetTraces} from '../src/services/logging/trace';
import {emptyPlaybackEventDiagnostics} from '../src/screens/PlayerScreen/types';

const fakeVideo = () => {
  const handlers = new Map<string, Array<() => void>>();
  return {
    currentTime: 10,
    paused: false,
    addEventListener: (event: string, handler: () => void) => {
      handlers.set(event, [...(handlers.get(event) ?? []), handler]);
    },
    removeEventListener: jest.fn(),
    pause: jest.fn(),
    emit: (event: string) => handlers.get(event)?.forEach((h) => h()),
  };
};

const setup = () => {
  const video = fakeVideo();
  const values: Record<string, unknown> = {
    activeContext: {isCurrent: () => true},
    playbackDiagnosticsStartedAt: Date.now(),
    playbackEventDiagnostics: emptyPlaybackEventDiagnostics(),
    playbackGeneration: 1,
    seekController: {seeking: false},
    sessionReady: true,
    sleepingRef: false,
    unmountedRef: false,
    videoRef: video,
    pendingAdaptiveResumeSeconds: null,
    isPausedRef: false,
  };
  const refs = new Proxy({} as Record<string, {current: unknown}>, {
    get: (cache, key: string) =>
      (cache[key] ??= {current: key in values ? values[key] : undefined}),
  });
  const noop = () => undefined;
  attachPlaybackEvents(
    {
      applyPendingInitialSeek: noop,
      applyPosition: noop,
      currentPositionTicks: () => 0,
      isLive: false,
      positionStore: {set: noop},
      refs: refs as never,
      revealControls: noop,
      scheduleControlsHide: noop,
      setBuffering: noop,
      setPaused: noop,
      setPlaybackFinished: noop,
      setStatusText: noop,
    },
    video as never,
    1,
  );
  const stalls = () =>
    (refs.playbackEventDiagnostics.current as {stalledEventCount: number})
      .stalledEventCount;
  return {video, refs, stalls};
};

describe('stall count', () => {
  it('does not count the buffering before the first picture', () => {
    const {video, stalls} = setup();
    video.emit('waiting');
    video.emit('playing');
    expect(stalls()).toBe(0);
  });

  it('counts a wait during playback once, however many events it sends', () => {
    const {video, stalls} = setup();
    video.emit('playing');
    video.emit('waiting');
    video.emit('waiting');
    video.emit('stalled');
    expect(stalls()).toBe(1);
    video.emit('playing');
    video.emit('waiting');
    expect(stalls()).toBe(2);
  });

  it('does not count the wait a seek causes', () => {
    const {video, refs, stalls} = setup();
    video.emit('playing');
    video.emit('seeking');
    video.emit('waiting');
    video.emit('playing');
    expect(stalls()).toBe(0);
    (refs.seekController.current as {seeking: boolean}).seeking = true;
    video.emit('waiting');
    expect(stalls()).toBe(0);
  });

  it('does not count a wait while paused', () => {
    const {video, refs, stalls} = setup();
    video.emit('playing');
    refs.isPausedRef.current = true;
    video.emit('waiting');
    expect(stalls()).toBe(0);
  });
});

describe('first picture breadcrumb', () => {
  beforeEach(() => resetTraces());
  const crumbs = () =>
    getTraces().filter(({label}) => label === 'playback.firstFrame');

  it('is left once per player, when it starts playing', () => {
    const {video} = setup();
    video.emit('waiting');
    expect(crumbs()).toHaveLength(0);
    video.emit('playing');
    video.emit('waiting');
    video.emit('playing');
    expect(crumbs()).toHaveLength(1);
  });

  it('is not left by a player that has been replaced', () => {
    const {video, refs} = setup();
    refs.playbackGeneration.current = 2;
    video.emit('playing');
    expect(crumbs()).toHaveLength(0);
  });
});
