import type {PlayerUiState} from '../src/screens/PlayerScreen/overlay/contract';
import {
  movieNoChapters,
  pausedEpisode,
  withState,
} from '../src/screens/PlayerScreen/overlay/fixtures/fakeUiState';
import {
  derivePrompt,
  OverlayAdapter,
  PlayerSurface,
  ScreenState,
} from '../src/screens/PlayerScreen/overlay/useOverlayAdapter';
import {toUiKey} from '../src/screens/PlayerScreen/remoteKeys';

const playing = withState(pausedEpisode, {paused: false, positionSec: 450});

const makeSurface = (overrides: Partial<PlayerSurface> = {}) => {
  const calls: string[] = [];
  const record =
    (name: string) =>
    (...args: unknown[]) => {
      calls.push([name, ...args].join(':'));
    };
  const surface: PlayerSurface = {
    isLive: () => false,
    hasNext: () => true,
    canSeek: () => true,
    positionSec: () => 450,
    pendingSeekSec: () => null,
    chapters: () => playing.chapters,
    togglePlay: record('togglePlay'),
    skipStep: record('skipStep'),
    releaseSeekKey: record('releaseSeekKey'),
    commitSeek: record('commitSeek'),
    cancelSeek: record('cancelSeek'),
    seekToSeconds: record('seekToSeconds'),
    selectAudio: record('selectAudio'),
    selectSubtitle: record('selectSubtitle'),
    setBitrate: record('setBitrate'),
    setSleep: record('setSleep'),
    toggleStats: record('toggleStats'),
    toggleTraces: record('toggleTraces'),
    playNext: record('playNext'),
    skipCredits: record('skipCredits'),
    dismissCredits: record('dismissCredits'),
    declineUpNext: record('declineUpNext'),
    changeChannel: record('changeChannel'),
    askStop: record('askStop'),
    cancelStop: record('cancelStop'),
    stop: record('stop'),
    retry: record('retry'),
    ...overrides,
  };
  return {surface, calls};
};

const setup = (
  state: PlayerUiState = playing,
  surfaceOverrides: Partial<PlayerSurface> = {},
) => {
  const {surface, calls} = makeSurface(surfaceOverrides);
  let clock = 1000;
  const adapter = new OverlayAdapter({
    surface: () => surface,
    buildState: () => state,
    onChange: () => undefined,
    now: () => clock,
  });
  const advance = (ms: number) => {
    clock += ms;
    jest.advanceTimersByTime(ms);
  };
  return {adapter, calls, advance};
};

const down = (eventType: string) => ({eventType, eventKeyAction: 0});
const up = (eventType: string) => ({eventType, eventKeyAction: 1});

describe('OverlayAdapter.runCommand', () => {
  it('maps every command onto the screen surface', () => {
    const {adapter, calls} = setup();
    const run = adapter.runCommand.bind(adapter);
    run({type: 'togglePlay'});
    run({type: 'seekStep', direction: 1, phase: 'press'});
    run({type: 'seekStep', direction: -1, phase: 'repeat'});
    run({type: 'seekStep', direction: -1, phase: 'release'});
    run({type: 'commitSeek'});
    run({type: 'cancelSeek'});
    run({type: 'seekTo', seconds: 900});
    run({type: 'startOver'});
    run({type: 'selectAudio', index: 2});
    run({type: 'selectSubtitle', index: null});
    run({type: 'selectSubtitle', index: 3});
    run({type: 'setBitrate', bitrate: 8000000});
    run({type: 'setBitrate', bitrate: undefined});
    run({type: 'setSleep', choice: 30});
    run({type: 'toggleStats'});
    run({type: 'toggleTraces'});
    run({type: 'playNext'});
    run({type: 'skipCredits'});
    run({type: 'dismissCredits'});
    run({type: 'declineUpNext'});
    run({type: 'changeChannel', direction: -1});
    run({type: 'askStop'});
    run({type: 'cancelStop'});
    run({type: 'stop'});
    run({type: 'retry'});
    expect(calls).toEqual([
      'togglePlay',
      'skipStep:1',
      'skipStep:-1',
      'releaseSeekKey:-1',
      'commitSeek',
      'cancelSeek',
      'seekToSeconds:900',
      'seekToSeconds:0',
      'selectAudio:2',
      'selectSubtitle:',
      'selectSubtitle:3',
      'setBitrate:8000000',
      'setBitrate:',
      'setSleep:30',
      'toggleStats',
      'toggleTraces',
      'playNext',
      'skipCredits',
      'dismissCredits',
      'declineUpNext',
      'changeChannel:-1',
      'askStop',
      'cancelStop',
      'stop',
      'retry',
    ]);
  });
});

describe('transportTap', () => {
  it('jumps to the next and previous chapter start', () => {
    const {adapter, calls} = setup();
    adapter.runCommand({type: 'transportTap', direction: 1});
    adapter.runCommand({type: 'transportTap', direction: -1});
    expect(calls).toEqual([
      'cancelSeek',
      'seekToSeconds:900',
      'cancelSeek',
      'seekToSeconds:400',
    ]);
  });

  it('starts from the pending seek target when there is one', () => {
    const {adapter, calls} = setup(playing, {pendingSeekSec: () => 1000});
    adapter.runCommand({type: 'transportTap', direction: 1});
    expect(calls).toEqual(['cancelSeek', 'seekToSeconds:1500']);
  });

  it('falls back to the one-step seek with no chapters', () => {
    const {adapter, calls} = setup(movieNoChapters, {chapters: () => []});
    adapter.runCommand({type: 'transportTap', direction: 1});
    adapter.runCommand({type: 'transportTap', direction: -1});
    expect(calls).toEqual(['skipStep:1', 'skipStep:-1']);
  });

  it('falls back to the one-step seek past the last chapter', () => {
    const {adapter, calls} = setup(playing, {positionSec: () => 2500});
    adapter.runCommand({type: 'transportTap', direction: 1});
    expect(calls).toEqual(['skipStep:1']);
  });

  it('does nothing when the screen would not take a seek', () => {
    const {adapter, calls} = setup(playing, {canSeek: () => false});
    adapter.runCommand({type: 'transportTap', direction: 1});
    expect(calls).toEqual([]);
  });
});

describe('Media Controls and the key copy of one press', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('a Media Controls rewind plus its key copy seeks once', () => {
    const {adapter, calls, advance} = setup();
    adapter.mediaControlsTransport(-1);
    advance(40);
    adapter.onKey(down('skip_backward'));
    advance(80);
    adapter.onKey(up('skip_backward'));
    expect(calls.filter((c) => c.startsWith('seekToSeconds'))).toEqual([
      'seekToSeconds:400',
    ]);
    adapter.dispose();
  });

  it('a key press followed by its Media Controls call seeks once', () => {
    const {adapter, calls, advance} = setup();
    adapter.onKey(down('skip_forward'));
    advance(40);
    adapter.mediaControlsTransport(1);
    adapter.onKey(up('skip_forward'));
    expect(calls.filter((c) => c.startsWith('seekToSeconds'))).toEqual([
      'seekToSeconds:900',
    ]);
    adapter.dispose();
  });

  it('two separate presses seek twice', () => {
    const {adapter, calls, advance} = setup();
    for (let i = 0; i < 2; i += 1) {
      adapter.mediaControlsTransport(1);
      advance(40);
      adapter.onKey(down('skip_forward'));
      advance(60);
      adapter.onKey(up('skip_forward'));
      advance(100);
    }
    expect(calls.filter((c) => c.startsWith('seekToSeconds'))).toHaveLength(2);
    adapter.dispose();
  });

  it('a key with no Media Controls call still taps once, repeats do not', () => {
    const {adapter, calls, advance} = setup();
    adapter.onKey(down('rewind'));
    for (let i = 0; i < 4; i += 1) {
      advance(i === 0 ? 500 : 200);
      adapter.onKey(down('rewind'));
    }
    adapter.onKey(up('rewind'));
    expect(calls.filter((c) => c.startsWith('seekToSeconds'))).toHaveLength(1);
    adapter.dispose();
  });

  it('drops a Media Controls call while a hold in that direction runs', () => {
    const {adapter, calls, advance} = setup();
    adapter.onKey(down('skip_forward'));
    advance(1000);
    adapter.mediaControlsTransport(1);
    expect(calls.filter((c) => c.startsWith('seekToSeconds'))).toHaveLength(1);
    adapter.dispose();
  });

  it('blocks both transport paths while picking a chapter', () => {
    const {adapter, calls} = setup();
    adapter.overlay = {...adapter.overlay, layer: 'chapters'};
    adapter.onKey(down('fast_forward'));
    adapter.mediaControlsTransport(1);
    expect(calls).toEqual([]);
    adapter.dispose();
  });

  it('Media Controls honors chapters and seek capability', () => {
    const {adapter, calls} = setup();
    adapter.mediaControlsTransport(1);
    expect(calls).toEqual(['cancelSeek', 'seekToSeconds:900']);
    adapter.dispose();
    const blocked = setup(playing, {canSeek: () => false});
    blocked.adapter.mediaControlsTransport(1);
    expect(blocked.calls).toEqual([]);
    blocked.adapter.dispose();
  });

  it('ignores Media Controls transport while options or a prompt is open', () => {
    const options = setup();
    options.adapter.onKey(down('menu'));
    options.adapter.mediaControlsTransport(1);
    expect(options.calls).toEqual([]);
    options.adapter.dispose();
    const prompt = setup(withState(playing, {prompt: {kind: 'exitConfirm'}}));
    prompt.adapter.mediaControlsTransport(1);
    expect(prompt.calls).toEqual([]);
    prompt.adapter.dispose();
  });
});

describe('holding Fast forward', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('plays next exactly once after 3 s, repeats included', () => {
    const {adapter, calls, advance} = setup();
    adapter.mediaControlsTransport(1);
    advance(40);
    adapter.onKey(down('skip_forward'));
    advance(500);
    adapter.onKey(down('skip_forward'));
    for (let elapsed = 500; elapsed < 3600; elapsed += 200) {
      advance(200);
      adapter.onKey(down('skip_forward'));
    }
    expect(calls.filter((c) => c === 'playNext')).toHaveLength(1);
    // The one tap, then the hold's cancelSeek before playNext.
    expect(calls.filter((c) => c.startsWith('seekToSeconds'))).toEqual([
      'seekToSeconds:900',
    ]);
    adapter.onKey(up('skip_forward'));
    advance(5000);
    expect(calls.filter((c) => c === 'playNext')).toHaveLength(1);
    adapter.dispose();
  });

  it('a release before 3 s keeps the chapter jump and does not play next', () => {
    const {adapter, calls, advance} = setup();
    adapter.onKey(down('skip_forward'));
    advance(2000);
    adapter.onKey(up('skip_forward'));
    advance(3000);
    expect(calls).not.toContain('playNext');
    expect(calls).toContain('seekToSeconds:900');
    adapter.dispose();
  });

  it('holding Rewind starts over', () => {
    const {adapter, calls, advance} = setup();
    adapter.onKey(down('rewind'));
    advance(3000);
    expect(calls.slice(-2)).toEqual(['cancelSeek', 'seekToSeconds:0']);
    adapter.dispose();
  });

  it('a prompt on screen keeps the hold from starting', () => {
    const {adapter, calls, advance} = setup(
      withState(playing, {prompt: {kind: 'exitConfirm'}}),
    );
    adapter.onKey(down('skip_forward'));
    advance(3500);
    expect(calls).not.toContain('playNext');
    adapter.dispose();
  });

  it('cancels a pending hold when options open', () => {
    const {adapter, calls, advance} = setup();
    adapter.onKey(down('skip_forward'));
    advance(800);
    adapter.onKey(down('menu'));
    advance(3000);
    expect(calls).not.toContain('playNext');
    adapter.dispose();
  });

  it('cancels a pending hold when a prompt appears', () => {
    let state: PlayerUiState = playing;
    const {surface, calls} = makeSurface();
    let clock = 1000;
    const adapter = new OverlayAdapter({
      surface: () => surface,
      buildState: () => state,
      onChange: () => undefined,
      now: () => clock,
    });
    const advance = (ms: number) => {
      clock += ms;
      jest.advanceTimersByTime(ms);
    };
    adapter.onKey(down('skip_forward'));
    advance(800);
    state = withState(playing, {prompt: {kind: 'exitConfirm'}});
    adapter.onKey(down('select'));
    advance(3000);
    expect(calls).not.toContain('playNext');
    adapter.dispose();
  });
});

describe('key phases and prompts', () => {
  it('treats a second press of a key held down as a repeat', () => {
    const {adapter, calls} = setup(
      withState(playing, {prompt: {kind: 'credits'}}),
    );
    adapter.onKey(down('select'));
    adapter.onKey(down('select'));
    expect(calls).toEqual(['skipCredits']);
    adapter.onKey(up('select'));
    adapter.onKey(down('select'));
    expect(calls).toEqual(['skipCredits', 'skipCredits']);
  });

  it('puts the focus on the prompt default when its kind changes', () => {
    let state: PlayerUiState = withState(playing, {
      prompt: {kind: 'exitConfirm'},
    });
    const {surface} = makeSurface();
    const adapter = new OverlayAdapter({
      surface: () => surface,
      buildState: () => state,
      onChange: () => undefined,
    });
    adapter.onKey(down('right'));
    expect(adapter.overlay.promptIndex).toBe(1);
    adapter.onKey(up('right'));
    state = withState(playing, {prompt: {kind: 'credits'}});
    adapter.syncPrompt(state);
    expect(adapter.overlay.promptIndex).toBe(0);
  });
});

describe('derivePrompt', () => {
  const screen = (patch: Partial<ScreenState>): ScreenState =>
    ({
      connectionLost: false,
      connectionChecking: false,
      connectionStillOffline: false,
      sleeping: false,
      handoff: false,
      startupError: null,
      showExitConfirm: false,
      endPrompt: null,
      creditsPrompt: false,
      optionsOpen: false,
      isStarting: false,
      nextEpisode: {id: 'next'} as ScreenState['nextEpisode'],
      ...patch,
    } as ScreenState);

  it('is none while only starting: the spinner is not a prompt', () => {
    expect(derivePrompt(screen({isStarting: true}))).toEqual({kind: 'none'});
  });

  it('follows the old handler priority', () => {
    expect(
      derivePrompt(screen({connectionLost: true, sleeping: true})).kind,
    ).toBe('connectionLost');
    expect(derivePrompt(screen({sleeping: true, handoff: true})).kind).toBe(
      'sleeping',
    );
    expect(
      derivePrompt(screen({startupError: 'x', showExitConfirm: true})),
    ).toEqual({kind: 'startupError', message: 'x'});
    expect(
      derivePrompt(
        screen({
          endPrompt: {kind: 'countdown', remainingSeconds: 7},
          creditsPrompt: true,
        }),
      ),
    ).toEqual({kind: 'upNext', secondsLeft: 7});
    expect(derivePrompt(screen({creditsPrompt: true}))).toEqual({
      kind: 'credits',
    });
    expect(
      derivePrompt(screen({creditsPrompt: true, optionsOpen: true})),
    ).toEqual({kind: 'none'});
  });
});

describe('toUiKey', () => {
  const key = (eventType: string, eventKeyAction = 0, alreadyDown = false) =>
    toUiKey({eventType, eventKeyAction}, alreadyDown);

  it.each([
    ['select', 'select'],
    ['enter', 'select'],
    ['back', 'back'],
    ['menu', 'menu'],
    ['context_menu', 'menu'],
    ['more', 'more'],
    ['up', 'up'],
    ['down', 'down'],
    ['left', 'left'],
    ['right', 'right'],
    ['play', 'playpause'],
    ['playpause', 'playpause'],
    ['playPause', 'playpause'],
    ['skip_forward', 'forward'],
    ['fast_forward', 'forward'],
    ['forward', 'forward'],
    ['skip_backward', 'rewind'],
    ['rewind', 'rewind'],
    ['info', 'info'],
    ['channel_up', 'channel_up'],
    ['channel_down', 'channel_down'],
    ['focus', 'other'],
    ['', 'other'],
  ])('%s is %s', (eventType, expected) => {
    expect(key(eventType).key).toBe(expected);
  });

  it('names the phase from the release and whether the key was down', () => {
    expect(key('select').phase).toBe('press');
    expect(key('select', 0, true).phase).toBe('repeat');
    expect(key('select', 1).phase).toBe('release');
    expect(key('select', 1, true).phase).toBe('release');
    expect(toUiKey({eventType: 'right_up'}).phase).toBe('release');
  });
});

describe('screen-driven layer changes', () => {
  it('reveals a hidden or peeking overlay and counts it as activity', () => {
    const {adapter} = setup();
    expect(adapter.overlay.layer).toBe('hidden');
    adapter.reveal();
    expect(adapter.overlay.layer).toBe('controls');
    expect(adapter.overlay.focus).toBe('seekbar');
    expect(adapter.activity).toBe(1);
    adapter.hide();
    adapter.peek();
    expect(adapter.overlay.layer).toBe('peek');
    adapter.reveal();
    expect(adapter.overlay.layer).toBe('controls');
  });

  it('leaves the options and chapters layers alone on reveal', () => {
    const {adapter} = setup();
    adapter.onKey(down('menu'));
    expect(adapter.overlay.layer).toBe('options');
    const before = adapter.activity;
    adapter.reveal();
    adapter.hide();
    adapter.peek();
    expect(adapter.overlay.layer).toBe('options');
    expect(adapter.activity).toBe(before);
  });

  it('puts focus back on the seek bar when it hides', () => {
    const {adapter} = setup();
    adapter.reveal();
    adapter.onKey(down('down'));
    expect(adapter.overlay.focus).toBe('buttons');
    adapter.hide();
    expect(adapter.overlay.layer).toBe('hidden');
    expect(adapter.overlay.focus).toBe('seekbar');
  });

  it('peeks only from hidden', () => {
    const {adapter} = setup();
    adapter.peek();
    expect(adapter.overlay.layer).toBe('peek');
    adapter.reveal();
    adapter.peek();
    expect(adapter.overlay.layer).toBe('controls');
  });

  it('counts the keys that use the controls', () => {
    const {adapter} = setup();
    adapter.reveal();
    const before = adapter.activity;
    adapter.onKey(down('down'));
    expect(adapter.activity).toBe(before + 1);
  });
});
