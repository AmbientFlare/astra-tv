import type {
  ButtonId,
  KeyPhase,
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
const sheet = (sheetPane: 'rail' | 'choices' = 'rail') =>
  at({layer: 'options', sheetPane, sheetSection: 'subtitles'});
const chapters = at({layer: 'chapters', focus: 'buttons', buttonIndex: 4});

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
      'skipBack',
      'playPause',
      'skipForward',
      'audioSubs',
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
      'options',
    ]);
  });

  it('is empty for live TV', () => {
    expect(visibleButtons(liveChannel)).toEqual([]);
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
  ] as const)('%s: other keys belong to the panel', (_n, p) => {
    for (const key of [
      'select',
      'left',
      'right',
      'up',
      'down',
      'playpause',
    ] as UiKey[]) {
      const r = run(hidden, prompt(p as PromptState), key);
      expect(r.handled).toBe(false);
      expect(r.commands).toEqual([]);
    }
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

  it('upNext: Menu does nothing and does not open the sheet', () => {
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
    '%s opens the sheet on the remembered section',
    (key) => {
      const o = at({
        layer: 'controls',
        sheetSection: 'sleep',
        sheetPane: 'choices',
      });
      const r = run(o, ep, key);
      expect(r.overlay).toMatchObject({
        layer: 'options',
        sheetPane: 'rail',
        sheetSection: 'sleep',
      });
    },
  );
  it('Menu from hidden opens the sheet', () => {
    expect(run(hidden, ep, 'menu').overlay.layer).toBe('options');
  });
  it('Menu closes the sheet to the seek bar', () => {
    const r = run(sheet('choices'), ep, 'menu');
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
    ['options', sheet()],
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
    for (const o of [sheet(), chapters]) {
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
  it('does not change channel with the sheet open', () => {
    const r = run(sheet(), liveChannel, 'up');
    expect(r.handled).toBe(false);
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
    it('audioSubs opens the sheet on Audio', () => {
      const r = dispatchKey(
        {...row(3), sheetSection: 'stats'},
        ep,
        'select',
        'press',
        buttons,
      );
      expect(r.overlay).toMatchObject({
        layer: 'options',
        sheetPane: 'rail',
        sheetSection: 'audio',
      });
    });
    it('options opens the sheet on the remembered section', () => {
      const o = {
        ...row(buttons.indexOf('options')),
        sheetSection: 'sleep' as const,
      };
      const r = dispatchKey(o, ep, 'select', 'press', buttons);
      expect(r.overlay).toMatchObject({
        layer: 'options',
        sheetSection: 'sleep',
        sheetPane: 'rail',
      });
    });
    it('chapters switches to the chapters layer', () => {
      expect(press('chapters').overlay.layer).toBe('chapters');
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

describe('dispatchKey: options sheet', () => {
  it('Back from choices returns to the rail', () => {
    const r = run(sheet('choices'), ep, 'back');
    expect(r.overlay).toMatchObject({
      layer: 'options',
      sheetPane: 'rail',
      sheetSection: 'subtitles',
    });
  });
  it('Back from the rail closes to controls on the seek bar', () => {
    expect(run(sheet(), ep, 'back').overlay).toMatchObject({
      layer: 'controls',
      focus: 'seekbar',
    });
  });
  it('every other key belongs to the sheet', () => {
    for (const key of [
      'up',
      'down',
      'left',
      'right',
      'select',
      'info',
    ] as UiKey[]) {
      const r = run(sheet(), ep, key);
      expect(r.handled).toBe(false);
      expect(r.commands).toEqual([]);
      expect(r.overlay).toEqual(sheet());
    }
  });
});

describe('dispatchKey: chapters row', () => {
  it('Back returns to controls with the Chapters button focused', () => {
    const r = run(chapters, ep, 'back');
    expect(r.overlay).toMatchObject({
      layer: 'controls',
      focus: 'buttons',
      buttonIndex: buttons.indexOf('chapters'),
    });
  });
  it('every other key belongs to the row', () => {
    for (const key of ['left', 'right', 'select', 'up', 'down'] as UiKey[]) {
      const r = run(chapters, ep, key);
      expect(r.handled).toBe(false);
      expect(r.commands).toEqual([]);
    }
  });
});
