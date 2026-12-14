import type {
  ButtonId,
  KeyPhase,
  OptionsPanel,
  OverlayState,
  PlayerCommand,
  PlayerUiState,
  PromptState,
  UiKey,
} from '../src/screens/PlayerScreen/overlay/contract';
import {initialOverlay} from '../src/screens/PlayerScreen/overlay/contract';
import {
  dispatchKey,
  visibleButtons,
} from '../src/screens/PlayerScreen/overlay/dispatch';
import {
  liveChannel,
  movieNoChapters,
  pausedEpisode,
  pendingSeek,
  upNextCountdown,
  withState,
} from '../src/screens/PlayerScreen/overlay/fixtures/fakeUiState';

const ep = withState(pausedEpisode, {paused: false});
const buttons = visibleButtons(ep);
const at = (patch: Partial<OverlayState>): OverlayState => ({
  ...initialOverlay(),
  ...patch,
});
const hidden = at({});
const peek = at({layer: 'peek'});
const bar = at({layer: 'controls', focus: 'seekbar'});
const row = (buttonIndex: number) =>
  at({layer: 'controls', focus: 'buttons', buttonIndex});
const popup = (
  optionsColumn = 0,
  optionsRow = 0,
  optionsPanel: OptionsPanel = 'all',
) => at({layer: 'options', optionsColumn, optionsRow, optionsPanel});
const chapters = at({
  layer: 'chapters',
  focus: 'buttons',
  buttonIndex: 4,
  chapterIndex: 2,
});

const run = (
  o: OverlayState,
  s: PlayerUiState,
  key: UiKey,
  phase: KeyPhase = 'press',
  b: readonly ButtonId[] = visibleButtons(s),
) => dispatchKey(o, s, key, phase, b);

const cmds = (...c: PlayerCommand[]) => c;

describe('visibleButtons', () => {
  it('lists the full row for an episode with chapters and a next title', () => {
    expect(visibleButtons(ep)).toEqual([
      'prevChapter',
      'skipBack',
      'playPause',
      'skipForward',
      'nextChapter',
      'audioSubs',
      'bitrate',
      'chapters',
      'next',
      'options',
    ]);
  });

  it('leaves out chapters and next when there are none', () => {
    expect(visibleButtons(movieNoChapters)).toEqual([
      'skipBack',
      'playPause',
      'skipForward',
      'audioSubs',
      'bitrate',
      'options',
    ]);
  });

  it('is empty for live TV', () => {
    expect(visibleButtons(liveChannel)).toEqual([]);
  });

  it('opens bitrate before options and Back returns focus to the bitrate button', () => {
    const opened = run(
      at({
        layer: 'controls',
        focus: 'buttons',
        buttonIndex: buttons.indexOf('bitrate'),
      }),
      ep,
      'select',
      'press',
    );
    expect(opened.overlay).toMatchObject({
      layer: 'options',
      optionsPanel: 'bitrate',
    });
    const closed = run(opened.overlay, ep, 'back');
    expect(closed.overlay).toMatchObject({
      layer: 'controls',
      focus: 'buttons',
      buttonIndex: buttons.indexOf('bitrate'),
    });
  });
});

describe('dispatchKey: releases', () => {
  it.each(['left', 'right', 'rewind', 'forward'] as UiKey[])(
    'a %s release ends acceleration',
    (key) => {
      const dir = key === 'left' || key === 'rewind' ? -1 : 1;
      const r = run(bar, ep, key, 'release');
      expect(r.commands).toEqual(
        cmds({type: 'seekStep', direction: dir, phase: 'release'}),
      );
      expect(r.overlay).toEqual(bar);
    },
  );

  it.each([
    'select',
    'back',
    'up',
    'down',
    'menu',
    'playpause',
    'info',
  ] as UiKey[])('a %s release does nothing', (key) => {
    const r = run(bar, ep, key, 'release');
    expect(r.commands).toEqual([]);
    expect(r.overlay).toEqual(bar);
  });

  it('a held Left ends its acceleration on release, even when hidden', () => {
    const r = run(peek, ep, 'left', 'release');
    expect(r.commands).toEqual(
      cmds({type: 'seekStep', direction: -1, phase: 'release'}),
    );
  });
});

describe('dispatchKey: prompts', () => {
  const prompt = (p: PromptState) => withState(ep, {prompt: p});
  const connectionLost: PromptState = {
    kind: 'connectionLost',
    checking: false,
    stillOffline: false,
  };
  const startupError: PromptState = {kind: 'startupError', message: 'x'};

  it.each([
    ['connectionLost', connectionLost],
    ['startupError', startupError],
  ] as const)('%s: Back stops', (_n, p) => {
    expect(run(hidden, prompt(p), 'back').commands).toEqual(
      cmds({type: 'stop'}),
    );
  });

  it.each([
    ['connectionLost', connectionLost],
    ['startupError', startupError],
    ['exitConfirm', {kind: 'exitConfirm'}],
    ['credits', {kind: 'credits'}],
    ['upNext', {kind: 'upNext', secondsLeft: 5}],
  ] as const)('%s: Up, Down and Play/Pause are swallowed', (_n, p) => {
    for (const key of ['up', 'down', 'playpause', 'info'] as UiKey[]) {
      const r = run(hidden, prompt(p as PromptState), key);
      expect(r.handled).toBe(true);
      expect(r.commands).toEqual([]);
      expect(r.overlay).toEqual(hidden);
    }
  });

  it.each([
    ['connectionLost', connectionLost, 2],
    ['startupError', startupError, 2],
    ['exitConfirm', {kind: 'exitConfirm'}, 2],
    ['credits', {kind: 'credits'}, 2],
    ['upNext', {kind: 'upNext', secondsLeft: 5}, 2],
    ['upNext confirm', {kind: 'upNext', secondsLeft: null}, 2],
  ] as const)('%s: Left and Right move the button, clamped', (_n, p, n) => {
    const s = prompt(p as PromptState);
    const at0 = at({promptIndex: 0});
    expect(run(at0, s, 'left').overlay.promptIndex).toBe(0);
    const right = run(at0, s, 'right');
    expect(right.overlay.promptIndex).toBe(1);
    expect(right.commands).toEqual([]);
    expect(run(right.overlay, s, 'right').overlay.promptIndex).toBe(n - 1);
    expect(run(right.overlay, s, 'left').overlay.promptIndex).toBe(0);
  });

  it('credits with no next title has one button, so focus stays', () => {
    const s = prompt({kind: 'credits'});
    const only = withState(s, {nextTitle: null});
    expect(run(at({}), only, 'right').overlay.promptIndex).toBe(0);
  });

  it("Select sends the focused button's command", () => {
    const sel = (p: PromptState, promptIndex: number) =>
      run(at({promptIndex}), prompt(p), 'select').commands;
    expect(sel({kind: 'exitConfirm'}, 0)).toEqual(cmds({type: 'cancelStop'}));
    // The stick suite presses Right then Select on "Stop Playback".
    expect(sel({kind: 'exitConfirm'}, 1)).toEqual(cmds({type: 'stop'}));
    expect(sel({kind: 'credits'}, 0)).toEqual(cmds({type: 'skipCredits'}));
    expect(sel({kind: 'credits'}, 1)).toEqual(cmds({type: 'playNext'}));
    expect(sel({kind: 'upNext', secondsLeft: 4}, 0)).toEqual(
      cmds({type: 'playNext'}),
    );
    expect(sel({kind: 'upNext', secondsLeft: 4}, 1)).toEqual(
      cmds({type: 'declineUpNext'}),
    );
    expect(sel(connectionLost, 0)).toEqual(cmds({type: 'retry'}));
    expect(sel(connectionLost, 1)).toEqual(cmds({type: 'stop'}));
    expect(sel(startupError, 0)).toEqual(cmds({type: 'retry'}));
    expect(sel(startupError, 1)).toEqual(cmds({type: 'stop'}));
  });

  it('a stale promptIndex is clamped to the buttons', () => {
    expect(
      run(at({promptIndex: 9}), prompt({kind: 'exitConfirm'}), 'select')
        .commands,
    ).toEqual(cmds({type: 'stop'}));
  });

  it('Select repeats do not press a prompt button again', () => {
    expect(
      run(
        at({promptIndex: 1}),
        prompt({kind: 'exitConfirm'}),
        'select',
        'repeat',
      ).commands,
    ).toEqual([]);
  });

  it('sleeping: Back stops, Select and Play/Pause toggle play, the rest is swallowed', () => {
    const s = prompt({kind: 'sleeping'});
    expect(run(hidden, s, 'back').commands).toEqual(cmds({type: 'stop'}));
    expect(run(hidden, s, 'select').commands).toEqual(
      cmds({type: 'togglePlay'}),
    );
    expect(run(hidden, s, 'playpause').commands).toEqual(
      cmds({type: 'togglePlay'}),
    );
    const other = run(hidden, s, 'left');
    expect(other.handled).toBe(true);
    expect(other.commands).toEqual([]);
  });

  it('handoff: Back stops, every other key is swallowed', () => {
    const s = prompt({kind: 'handoff'});
    expect(run(hidden, s, 'back').commands).toEqual(cmds({type: 'stop'}));
    for (const key of [
      'select',
      'left',
      'menu',
      'playpause',
      'up',
    ] as UiKey[]) {
      const r = run(hidden, s, key);
      expect(r.handled).toBe(true);
      expect(r.commands).toEqual([]);
    }
  });

  it('upNext: Back declines', () => {
    expect(run(hidden, upNextCountdown, 'back').commands).toEqual(
      cmds({type: 'declineUpNext'}),
    );
  });

  it('upNext: Menu does nothing and does not open the pop-up', () => {
    for (const key of ['menu', 'more'] as UiKey[]) {
      const r = run(bar, upNextCountdown, key);
      expect(r.handled).toBe(true);
      expect(r.commands).toEqual([]);
      expect(r.overlay).toEqual(bar);
    }
  });

  it('credits: Back or Menu dismisses', () => {
    const s = prompt({kind: 'credits'});
    expect(run(hidden, s, 'back').commands).toEqual(
      cmds({type: 'dismissCredits'}),
    );
    expect(run(hidden, s, 'menu').commands).toEqual(
      cmds({type: 'dismissCredits'}),
    );
  });

  it('exitConfirm: Back cancels the stop', () => {
    expect(run(hidden, prompt({kind: 'exitConfirm'}), 'back').commands).toEqual(
      cmds({type: 'cancelStop'}),
    );
  });

  it('seeking is blocked while a prompt shows', () => {
    for (const p of [
      {kind: 'credits'},
      {kind: 'upNext', secondsLeft: 3},
      {kind: 'sleeping'},
      {kind: 'handoff'},
    ] as PromptState[]) {
      for (const key of ['left', 'right', 'rewind', 'forward'] as UiKey[]) {
        const r = run(hidden, prompt(p), key);
        expect(r.commands).toEqual([]);
      }
    }
  });

  it('a prompt wins over a pending seek', () => {
    const s = withState(pendingSeek, {prompt: {kind: 'exitConfirm'}});
    expect(run(hidden, s, 'back').commands).toEqual(cmds({type: 'cancelStop'}));
  });
});

describe('dispatchKey: pending seek', () => {
  const s = pendingSeek;
  it('Select commits', () => {
    expect(run(peek, s, 'select').commands).toEqual(cmds({type: 'commitSeek'}));
  });
  it('Back cancels it and does not ask Stop?', () => {
    const r = run(peek, s, 'back');
    expect(r.commands).toEqual(cmds({type: 'cancelSeek'}));
    expect(r.commands.some((c) => c.type === 'askStop')).toBe(false);
  });
  it('Play/Pause commits and plays only if paused', () => {
    expect(run(peek, s, 'playpause').commands).toEqual(
      cmds({type: 'commitSeek'}),
    );
    expect(
      run(peek, withState(s, {paused: true}), 'playpause').commands,
    ).toEqual(cmds({type: 'commitSeek'}, {type: 'togglePlay'}));
  });
  it('Left and Right keep stepping, press and repeat', () => {
    expect(run(peek, s, 'left', 'repeat').commands).toEqual(
      cmds({type: 'seekStep', direction: -1, phase: 'repeat'}),
    );
    expect(run(peek, s, 'right').commands).toEqual(
      cmds({type: 'seekStep', direction: 1, phase: 'press'}),
    );
  });
  it('Up, Down and Menu are swallowed', () => {
    for (const key of ['up', 'down', 'menu'] as UiKey[]) {
      const r = run(bar, s, key);
      expect(r.handled).toBe(true);
      expect(r.commands).toEqual([]);
      expect(r.overlay).toEqual(bar);
    }
  });
  it('Left from hidden becomes peek', () => {
    expect(run(hidden, s, 'left').overlay.layer).toBe('peek');
  });
  it('Rewind and Fast forward follow the tap rule', () => {
    expect(run(peek, s, 'rewind').commands).toEqual(
      cmds({type: 'transportTap', direction: -1}),
    );
  });
});

describe('dispatchKey: menu, play/pause, transport', () => {
  it.each(['menu', 'more'] as UiKey[])(
    "%s opens the pop-up on the Audio column's selected row",
    (key) => {
      const s = withState(ep, {selectedAudioIndex: 2});
      const o = at({layer: 'controls', optionsColumn: 3, optionsRow: 1});
      const r = run(o, s, key);
      expect(r.overlay).toMatchObject({
        layer: 'options',
        optionsColumn: 0,
        optionsRow: 1,
      });
    },
  );
  it('Menu opens on row 0 when the Audio column has nothing selected', () => {
    const s = withState(ep, {selectedAudioIndex: null});
    expect(run(hidden, s, 'menu').overlay).toMatchObject({
      layer: 'options',
      optionsColumn: 0,
      optionsRow: 0,
    });
    const none = withState(ep, {audioTracks: [], selectedAudioIndex: null});
    expect(run(hidden, none, 'menu').overlay.optionsRow).toBe(0);
  });
  it('Menu from hidden opens the pop-up', () => {
    expect(run(hidden, ep, 'menu').overlay.layer).toBe('options');
  });
  it('Menu closes the pop-up to the seek bar', () => {
    const r = run(popup(1, 2), ep, 'menu');
    expect(r.overlay).toMatchObject({layer: 'controls', focus: 'seekbar'});
  });
  it('Menu repeats are swallowed', () => {
    const r = run(bar, ep, 'menu', 'repeat');
    expect(r.overlay).toEqual(bar);
  });

  it.each([
    ['hidden', hidden],
    ['peek', peek],
    ['seekbar', bar],
    ['buttons', row(3)],
    ['options', popup()],
    ['chapters', chapters],
  ] as const)('Play/Pause toggles in %s and keeps layer and focus', (_n, o) => {
    const r = run(o, ep, 'playpause');
    expect(r.commands).toEqual(cmds({type: 'togglePlay'}));
    expect(r.overlay).toEqual(o);
  });

  it.each(['rewind', 'forward'] as UiKey[])(
    'a %s tap sends transportTap once',
    (key) => {
      const dir = key === 'rewind' ? -1 : 1;
      const press = run(bar, ep, key);
      expect(press.commands).toEqual(
        cmds({type: 'transportTap', direction: dir}),
      );
      expect(press.overlay).toEqual(bar);
      const repeat = run(bar, ep, key, 'repeat');
      expect(repeat.commands).toEqual([]);
      expect(repeat.handled).toBe(true);
    },
  );

  it('a transport tap from hidden shows the peek strip', () => {
    expect(run(hidden, ep, 'forward').overlay.layer).toBe('peek');
  });

  it('transport keys are ignored in the options and chapters layers', () => {
    for (const o of [popup(), chapters]) {
      const r = run(o, ep, 'forward');
      expect(r.commands).toEqual([]);
      expect(r.overlay).toEqual(o);
      expect(r.handled).toBe(true);
    }
  });

  it('transport keys do nothing on live', () => {
    for (const o of [hidden, bar]) {
      const r = run(o, liveChannel, 'forward');
      expect(r.commands).toEqual([]);
    }
  });
});

describe('dispatchKey: live', () => {
  it.each([
    ['up', 1],
    ['channel_up', 1],
    ['down', -1],
    ['channel_down', -1],
  ] as const)('%s changes channel %i', (key, direction) => {
    const r = run(hidden, liveChannel, key);
    expect(r.commands).toEqual(cmds({type: 'changeChannel', direction}));
    expect(r.overlay.layer).toBe('controls');
  });
  it('does not change channel with the pop-up open', () => {
    const r = run(popup(), liveChannel, 'up');
    expect(r.handled).toBe(true);
    expect(r.commands).toEqual([]);
  });
  it('Left and Right do not seek', () => {
    expect(run(hidden, liveChannel, 'left').commands).toEqual([]);
    expect(run(bar, liveChannel, 'right').commands).toEqual([]);
  });
  it('channel keys do nothing off live', () => {
    expect(run(hidden, ep, 'channel_up').commands).toEqual([]);
  });
});

describe('dispatchKey: hidden and peek', () => {
  it.each([
    ['hidden', hidden],
    ['peek', peek],
  ] as const)('%s: Left and Right seek and show peek', (_n, o) => {
    const r = run(o, ep, 'right', 'repeat');
    expect(r.commands).toEqual(
      cmds({type: 'seekStep', direction: 1, phase: 'repeat'}),
    );
    expect(r.overlay.layer).toBe('peek');
  });
  it.each([
    ['hidden', hidden],
    ['peek', peek],
  ] as const)('%s: Back asks Stop?', (_n, o) => {
    expect(run(o, ep, 'back').commands).toEqual(cmds({type: 'askStop'}));
  });
  it.each([
    ['hidden', hidden],
    ['peek', peek],
  ] as const)(
    '%s: Up, Down, Select and info open the controls on the seek bar',
    (_n, o) => {
      for (const key of ['up', 'down', 'select', 'info'] as UiKey[]) {
        const r = run(o, ep, key);
        expect(r.overlay).toMatchObject({layer: 'controls', focus: 'seekbar'});
        expect(r.commands).toEqual([]);
      }
    },
  );
  it('Down never plays the next title', () => {
    for (const o of [hidden, peek, bar, row(2)]) {
      const r = run(o, ep, 'down');
      expect(r.commands.some((c) => c.type === 'playNext')).toBe(false);
    }
  });
  it('other keys are swallowed', () => {
    for (const key of ['other', 'channel_up'] as UiKey[]) {
      const r = run(hidden, ep, key);
      expect(r.handled).toBe(true);
      expect(r.commands).toEqual([]);
      expect(r.overlay).toEqual(hidden);
    }
  });
  it('Select repeats are swallowed', () => {
    const r = run(hidden, ep, 'select', 'repeat');
    expect(r.overlay).toEqual(hidden);
  });
});

describe('dispatchKey: controls, seek bar focused', () => {
  it('Left and Right seek and restart the hide timer', () => {
    const r = run(bar, ep, 'left');
    expect(r.commands).toEqual(
      cmds({type: 'seekStep', direction: -1, phase: 'press'}),
    );
    expect(r.restartHideTimer).toBe(true);
    expect(r.overlay).toEqual(bar);
  });
  it('Down moves to the buttons, on Play/Pause', () => {
    const r = run(bar, ep, 'down');
    expect(r.overlay).toMatchObject({
      focus: 'buttons',
      buttonIndex: buttons.indexOf('playPause'),
    });
    expect(r.commands).toEqual([]);
  });
  it('Down lands on Play/Pause, by position, with and without chapters', () => {
    expect(run(bar, ep, 'down').overlay.buttonIndex).toBe(2);
    expect(run(bar, movieNoChapters, 'down').overlay.buttonIndex).toBe(1);
  });
  it('Select toggles play', () => {
    expect(run(bar, ep, 'select').commands).toEqual(cmds({type: 'togglePlay'}));
  });
  it('Select repeats are swallowed', () => {
    expect(run(bar, ep, 'select', 'repeat').commands).toEqual([]);
  });
  it('Up only restarts the hide timer', () => {
    const r = run(bar, ep, 'up');
    expect(r.commands).toEqual([]);
    expect(r.overlay).toEqual(bar);
    expect(r.restartHideTimer).toBe(true);
  });
  it('Back hides the controls', () => {
    const r = run(bar, ep, 'back');
    expect(r.overlay.layer).toBe('hidden');
    expect(r.commands).toEqual([]);
    expect(r.restartHideTimer).toBe(false);
  });
});

describe('dispatchKey: controls, buttons focused', () => {
  it('Right and Left move focus', () => {
    expect(run(row(1), ep, 'right').overlay.buttonIndex).toBe(2);
    expect(run(row(1), ep, 'left').overlay.buttonIndex).toBe(0);
  });
  it('focus stops at the ends and does not wrap', () => {
    expect(run(row(0), ep, 'left').overlay.buttonIndex).toBe(0);
    const last = buttons.length - 1;
    expect(run(row(last), ep, 'right').overlay.buttonIndex).toBe(last);
  });
  it('Up returns to the seek bar', () => {
    expect(run(row(3), ep, 'up').overlay).toMatchObject({focus: 'seekbar'});
  });
  it('Back hides the controls and resets focus to the seek bar', () => {
    expect(run(row(3), ep, 'back').overlay).toMatchObject({
      layer: 'hidden',
      focus: 'seekbar',
    });
  });
  it('Down is swallowed', () => {
    const r = run(row(3), ep, 'down');
    expect(r.commands).toEqual([]);
    expect(r.overlay).toEqual(row(3));
  });

  describe('Select presses the focused button', () => {
    const press = (id: ButtonId, s = ep) => {
      const b = visibleButtons(s);
      return run(row(b.indexOf(id)), s, 'select', 'press', b);
    };
    it('playPause', () => {
      expect(press('playPause').commands).toEqual(cmds({type: 'togglePlay'}));
    });
    it('skipBack and skipForward', () => {
      expect(press('skipBack').commands).toEqual(
        cmds({type: 'seekStep', direction: -1, phase: 'press'}),
      );
      expect(press('skipForward').commands).toEqual(
        cmds({type: 'seekStep', direction: 1, phase: 'press'}),
      );
    });
    it("audioSubs opens the panel on the Audio column's selected row", () => {
      const s = withState(ep, {selectedAudioIndex: 2});
      const b = visibleButtons(s);
      const r = run(
        {...row(b.indexOf('audioSubs')), optionsColumn: 2, optionsRow: 4},
        s,
        'select',
        'press',
        b,
      );
      expect(r.overlay).toMatchObject({
        layer: 'options',
        optionsColumn: 0,
        optionsRow: 1,
      });
      expect(r.commands).toEqual([]);
    });
    it('chapters opens the row on the current chapter', () => {
      const r = press('chapters');
      expect(r.overlay).toMatchObject({layer: 'chapters', chapterIndex: 3});
      expect(r.commands).toEqual([]);
      const early = press('chapters', withState(ep, {positionSec: 450}));
      expect(early.overlay.chapterIndex).toBe(1);
    });
    describe('chapter buttons', () => {
      const three = (positionSec: number) =>
        withState(ep, {
          positionSec,
          chapters: [
            {name: 'One', startSec: 0},
            {name: 'Two', startSec: 600},
            {name: 'Three', startSec: 1200},
          ],
        });
      it('prevChapter seeks to the previous chapter start', () => {
        expect(press('prevChapter', three(700)).commands).toEqual(
          cmds({type: 'seekTo', seconds: 600}),
        );
      });
      it('prevChapter restarts the chapter when only just in', () => {
        expect(press('prevChapter', three(601)).commands).toEqual(
          cmds({type: 'seekTo', seconds: 0}),
        );
      });
      it('nextChapter seeks to the next chapter start', () => {
        expect(press('nextChapter', three(700)).commands).toEqual(
          cmds({type: 'seekTo', seconds: 1200}),
        );
      });
      it('nextChapter in the last chapter does nothing', () => {
        const s = three(1250);
        const b = visibleButtons(s);
        const o = row(b.indexOf('nextChapter'));
        const r = run(o, s, 'select', 'press', b);
        expect(r.commands).toEqual([]);
        expect(r.overlay).toEqual(o);
      });
    });
    it('next plays the next title', () => {
      expect(press('next').commands).toEqual(cmds({type: 'playNext'}));
    });
    it('Select repeats do not press again', () => {
      const r = run(row(1), ep, 'select', 'repeat');
      expect(r.commands).toEqual([]);
    });
  });
});

describe('dispatchKey: the separate panels', () => {
  it('Select on Audio & subtitles opens the tracks panel', () => {
    const b = visibleButtons(ep);
    const r = run(row(b.indexOf('audioSubs')), ep, 'select', 'press', b);
    expect(r.overlay).toMatchObject({
      layer: 'options',
      optionsPanel: 'tracks',
      optionsColumn: 0,
      optionsRow: 0,
    });
  });
  it('Select on Options opens the settings panel on the Sleep column', () => {
    const b = visibleButtons(ep);
    const r = run(row(b.indexOf('options')), ep, 'select', 'press', b);
    expect(r.overlay).toMatchObject({
      layer: 'options',
      optionsPanel: 'settings',
      optionsColumn: 0,
      optionsRow: 0,
    });
  });
  it('Menu from hidden or controls opens the whole pop-up', () => {
    expect(run(hidden, ep, 'menu').overlay.optionsPanel).toBe('all');
    expect(run(bar, ep, 'menu').overlay.optionsPanel).toBe('all');
  });
  it('the tracks panel lands on the selected audio track', () => {
    const s = withState(ep, {selectedAudioIndex: 2});
    const b = visibleButtons(s);
    const r = run(row(b.indexOf('audioSubs')), s, 'select', 'press', b);
    expect(r.overlay.optionsRow).toBe(1);
  });
  it('the tracks panel with no audio tracks opens without throwing', () => {
    const s = withState(ep, {audioTracks: [], selectedAudioIndex: null});
    const b = visibleButtons(s);
    const r = run(row(b.indexOf('audioSubs')), s, 'select', 'press', b);
    expect(r.overlay).toMatchObject({
      layer: 'options',
      optionsPanel: 'tracks',
      optionsColumn: 0,
      optionsRow: 0,
    });
    expect(run(r.overlay, s, 'select').commands).toEqual([]);
    expect(run(r.overlay, s, 'right').overlay.optionsColumn).toBe(1);
  });
  it('Left and Right stop at the two columns of the tracks panel', () => {
    expect(run(popup(1, 0, 'tracks'), ep, 'right').overlay.optionsColumn).toBe(
      1,
    );
    expect(run(popup(0, 0, 'tracks'), ep, 'left').overlay.optionsColumn).toBe(
      0,
    );
  });
  it('a subtitle pick in the tracks panel keeps layer and row', () => {
    const o = popup(1, 2, 'tracks');
    const r = run(o, ep, 'select');
    expect(r.overlay).toEqual(o);
    expect(r.commands).toHaveLength(1);
  });
  it('Back and Menu close the Menu pop-up to the seek bar', () => {
    for (const key of ['back', 'menu'] as UiKey[]) {
      expect(run(popup(0, 0, 'all'), ep, key).overlay).toMatchObject({
        layer: 'controls',
        focus: 'seekbar',
      });
    }
  });
  it('Back and Menu close Audio & Subtitles to its button', () => {
    const b = visibleButtons(ep);
    for (const key of ['back', 'menu'] as UiKey[]) {
      const r = run(popup(1, 2, 'tracks'), ep, key, 'press', b);
      expect(r.overlay).toMatchObject({
        layer: 'controls',
        focus: 'buttons',
        buttonIndex: b.indexOf('audioSubs'),
      });
      expect(r.restartHideTimer).toBe(true);
    }
  });
  it('Back and Menu close Options to its button', () => {
    for (const s of [ep, movieNoChapters]) {
      const b = visibleButtons(s);
      for (const key of ['back', 'menu'] as UiKey[]) {
        const r = run(popup(0, 1, 'settings'), s, key, 'press', b);
        expect(r.overlay).toMatchObject({
          layer: 'controls',
          focus: 'buttons',
          buttonIndex: b.indexOf('options'),
        });
      }
    }
  });
  it('a button panel opened and closed again lands where it started', () => {
    const b = visibleButtons(ep);
    const opened = run(row(b.indexOf('audioSubs')), ep, 'select', 'press', b);
    expect(run(opened.overlay, ep, 'back', 'press', b).overlay).toMatchObject({
      layer: 'controls',
      focus: 'buttons',
      buttonIndex: b.indexOf('audioSubs'),
    });
  });
});

describe('dispatchKey: the Menu pop-up', () => {
  // ep: audio [English 5.1 (sel), Spanish 2.0]; subtitles [Off (sel), 3 tracks];
  // sleep [Off (sel), 15, 30, 60, 90, End of episode]; diagnostics [2 toggles].
  it('Up and Down move the row and stop at the ends', () => {
    expect(run(popup(1, 0), ep, 'down').overlay).toMatchObject({
      optionsColumn: 1,
      optionsRow: 1,
    });
    expect(run(popup(1, 3), ep, 'down').overlay.optionsRow).toBe(3);
    expect(run(popup(1, 1), ep, 'up').overlay.optionsRow).toBe(0);
    expect(run(popup(1, 0), ep, 'up').overlay.optionsRow).toBe(0);
  });
  it('Left and Right jump columns, landing on the selected row', () => {
    const s = withState(ep, {sleep: {choice: 60}});
    const r = run(popup(1, 2), s, 'right');
    expect(r.overlay).toMatchObject({optionsColumn: 2, optionsRow: 3});
    const back = run(r.overlay, s, 'left');
    expect(back.overlay).toMatchObject({optionsColumn: 1, optionsRow: 0});
  });
  it('a column with nothing selected lands on its first row', () => {
    const s = withState(ep, {selectedSubtitleIndex: 99});
    expect(run(popup(0, 0), s, 'right').overlay).toMatchObject({
      optionsColumn: 1,
      optionsRow: 0,
    });
  });
  it('Left and Right stop at the first and last column', () => {
    expect(run(popup(0, 1), ep, 'left').overlay.optionsColumn).toBe(0);
    expect(run(popup(3, 0), ep, 'right').overlay.optionsColumn).toBe(3);
  });
  it('an empty Audio column has no row to move to', () => {
    const s = withState(ep, {audioTracks: [], selectedAudioIndex: null});
    const r = run(popup(0, 0), s, 'down');
    expect(r.overlay.optionsRow).toBe(0);
    expect(run(popup(0, 0), s, 'select').commands).toEqual([]);
    expect(run(popup(0, 0), s, 'select').overlay).toEqual(popup(0, 0));
  });
  it('an audio pick sends selectAudio and keeps the panel open', () => {
    const r = run(popup(0, 1), ep, 'select');
    expect(r.commands).toEqual(cmds({type: 'selectAudio', index: 2}));
    expect(r.overlay).toEqual(popup(0, 1));
  });
  it('subtitle picks, including Off, send selectSubtitle and stay open', () => {
    const off = run(popup(1, 0, 'tracks'), ep, 'select');
    expect(off.commands).toEqual(cmds({type: 'selectSubtitle', index: null}));
    expect(off.overlay).toEqual(popup(1, 0, 'tracks'));
    const r = run(popup(1, 3, 'tracks'), ep, 'select');
    expect(r.commands).toEqual(cmds({type: 'selectSubtitle', index: 5}));
    expect(r.overlay).toEqual(popup(1, 3, 'tracks'));
  });
  it('a sleep pick sends setSleep and closes the panel', () => {
    const r = run(popup(2, 2), ep, 'select');
    expect(r.commands).toEqual(cmds({type: 'setSleep', choice: 30}));
    expect(r.overlay).toMatchObject({layer: 'hidden', focus: 'seekbar'});
    expect(run(popup(2, 5), ep, 'select').commands).toEqual(
      cmds({type: 'setSleep', choice: 'endOfItem'}),
    );
  });
  it('the diagnostics toggles keep the pop-up open', () => {
    expect(run(popup(3, 0), ep, 'select')).toMatchObject({
      commands: cmds({type: 'toggleStats'}),
      overlay: popup(3, 0),
    });
    expect(run(popup(3, 1), ep, 'select').commands).toEqual(
      cmds({type: 'toggleTraces'}),
    );
  });
  it('a stale row is clamped before it is pressed', () => {
    expect(run(popup(3, 9), ep, 'select').commands).toEqual(
      cmds({type: 'toggleTraces'}),
    );
  });
  it('Select repeats do not press a row again', () => {
    expect(run(popup(2, 2), ep, 'select', 'repeat').commands).toEqual([]);
  });
  it('Back closes to controls on the seek bar', () => {
    expect(run(popup(2, 2), ep, 'back').overlay).toMatchObject({
      layer: 'controls',
      focus: 'seekbar',
    });
  });
  it('Play/Pause works and the pop-up stays open', () => {
    const r = run(popup(2, 2), ep, 'playpause');
    expect(r.commands).toEqual(cmds({type: 'togglePlay'}));
    expect(r.overlay).toEqual(popup(2, 2));
  });
  it("a pending seek does not take the pop-up's keys", () => {
    const r = run(popup(0, 1), pendingSeek, 'select');
    expect(r.commands).toEqual(cmds({type: 'selectAudio', index: 2}));
  });
  it('info and other keys are swallowed and nothing is unhandled', () => {
    for (const key of ['info', 'other', 'channel_up'] as UiKey[]) {
      const r = run(popup(1, 1), ep, key);
      expect(r.handled).toBe(true);
      expect(r.commands).toEqual([]);
      expect(r.overlay).toEqual(popup(1, 1));
    }
  });
});

describe('dispatchKey: chapters row', () => {
  it('Left and Right move the chapter and stop at the ends', () => {
    expect(run(chapters, ep, 'left').overlay.chapterIndex).toBe(1);
    expect(run(chapters, ep, 'right').overlay.chapterIndex).toBe(3);
    expect(
      run(at({layer: 'chapters', chapterIndex: 0}), ep, 'left').overlay
        .chapterIndex,
    ).toBe(0);
    expect(
      run(at({layer: 'chapters', chapterIndex: 4}), ep, 'right').overlay
        .chapterIndex,
    ).toBe(4);
  });
  it('Select seeks to the chapter and returns to controls on the seek bar', () => {
    const r = run(chapters, ep, 'select');
    expect(r.commands).toEqual(cmds({type: 'seekTo', seconds: 900}));
    expect(r.overlay).toMatchObject({layer: 'controls', focus: 'seekbar'});
  });
  it('Back returns to controls with the Chapters button focused', () => {
    const r = run(chapters, ep, 'back');
    expect(r.overlay).toMatchObject({
      layer: 'controls',
      focus: 'buttons',
      buttonIndex: buttons.indexOf('chapters'),
    });
  });
  it('Up, Down and info are swallowed', () => {
    for (const key of ['up', 'down', 'info', 'other'] as UiKey[]) {
      const r = run(chapters, ep, key);
      expect(r.handled).toBe(true);
      expect(r.commands).toEqual([]);
      expect(r.overlay).toEqual(chapters);
    }
  });
  it("a pending seek does not take the row's keys", () => {
    const r = run(chapters, pendingSeek, 'select');
    expect(r.commands).toEqual(cmds({type: 'seekTo', seconds: 900}));
  });
});

describe('dispatchKey: nothing the player uses is unhandled', () => {
  const states: Array<[string, OverlayState, PlayerUiState]> = [
    ['hidden', hidden, ep],
    ['peek', peek, ep],
    ['controls', bar, ep],
    ['buttons', row(2), ep],
    ['options', popup(1, 1), ep],
    ['chapters', chapters, ep],
    ['pending seek', bar, pendingSeek],
    ['live', hidden, liveChannel],
    ['upNext', hidden, upNextCountdown],
    ['exitConfirm', hidden, withState(ep, {prompt: {kind: 'exitConfirm'}})],
  ];
  const keys: UiKey[] = [
    'up',
    'down',
    'left',
    'right',
    'select',
    'back',
    'menu',
    'playpause',
    'rewind',
    'forward',
    'info',
    'more',
    'channel_up',
    'channel_down',
    'other',
  ];
  it.each(states)('%s: every key is handled', (_n, o, s) => {
    for (const key of keys) {
      for (const phase of ['press', 'repeat', 'release'] as KeyPhase[]) {
        expect(run(o, s, key, phase).handled).toBe(true);
      }
    }
  });
});
