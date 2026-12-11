import type {
  ButtonId,
  KeyPhase,
  OverlayState,
  PlayerCommand,
  PlayerUiState,
  UiKey,
} from './contract';

export interface DispatchResult {
  overlay: OverlayState;
  commands: PlayerCommand[];
  /**
   * False when a focused native view (a sheet list, the chapters row or a
   * prompt's buttons) owns the key and the handler does nothing more.
   */
  handled: boolean;
  /** The key was used on the controls, so the hide timer starts again. */
  restartHideTimer: boolean;
}

/** The control bar's buttons, in order, for this state. */
export const visibleButtons = (s: PlayerUiState): ButtonId[] => {
  if (s.live) {
    return [];
  }
  const row: ButtonId[] = ['skipBack', 'playPause', 'skipForward', 'audioSubs'];
  if (s.chapters.length > 0) {
    row.push('chapters');
  }
  if (s.nextTitle !== null) {
    row.push('next');
  }
  row.push('options');
  return row;
};

const dirOf = (key: UiKey): 1 | -1 | 0 =>
  key === 'right' || key === 'forward'
    ? 1
    : key === 'left' || key === 'rewind'
    ? -1
    : 0;

const isSeekKey = (key: UiKey) =>
  key === 'left' || key === 'right' || key === 'rewind' || key === 'forward';

const isTransport = (key: UiKey) => key === 'rewind' || key === 'forward';

const isMenu = (key: UiKey) => key === 'menu' || key === 'more';

const result = (
  overlay: OverlayState,
  commands: PlayerCommand[] = [],
  handled = true,
  restartHideTimer = false,
): DispatchResult => ({overlay, commands, handled, restartHideTimer});

const owned = (o: OverlayState) => result(o, [], false);

const dispatchPrompt = (
  o: OverlayState,
  s: PlayerUiState,
  key: UiKey,
): DispatchResult | null => {
  switch (s.prompt.kind) {
    case 'none':
      return null;
    case 'connectionLost':
    case 'startupError':
      return key === 'back' ? result(o, [{type: 'stop'}]) : owned(o);
    case 'sleeping':
      if (key === 'back') {
        return result(o, [{type: 'stop'}]);
      }
      return key === 'select' || key === 'playpause'
        ? result(o, [{type: 'togglePlay'}])
        : result(o);
    case 'handoff':
      return key === 'back' ? result(o, [{type: 'stop'}]) : result(o);
    case 'upNext':
      if (key === 'back') {
        return result(o, [{type: 'declineUpNext'}]);
      }
      return isMenu(key) ? result(o) : owned(o);
    case 'credits':
      return key === 'back' || isMenu(key)
        ? result(o, [{type: 'dismissCredits'}])
        : owned(o);
    case 'exitConfirm':
      return key === 'back' ? result(o, [{type: 'cancelStop'}]) : owned(o);
  }
};

const openControls = (o: OverlayState): OverlayState => ({
  ...o,
  layer: 'controls',
  focus: 'seekbar',
});

const openSheet = (
  o: OverlayState,
  section: OverlayState['sheetSection'],
): OverlayState => ({
  ...o,
  layer: 'options',
  sheetPane: 'rail',
  sheetSection: section,
});

const pressButton = (
  o: OverlayState,
  id: ButtonId,
): {overlay: OverlayState; commands: PlayerCommand[]} => {
  switch (id) {
    case 'playPause':
      return {overlay: o, commands: [{type: 'togglePlay'}]};
    case 'skipBack':
      return {
        overlay: o,
        commands: [{type: 'seekStep', direction: -1, phase: 'press'}],
      };
    case 'skipForward':
      return {
        overlay: o,
        commands: [{type: 'seekStep', direction: 1, phase: 'press'}],
      };
    case 'audioSubs':
      return {overlay: openSheet(o, 'audio'), commands: []};
    case 'options':
      return {overlay: openSheet(o, o.sheetSection), commands: []};
    case 'chapters':
      return {overlay: {...o, layer: 'chapters'}, commands: []};
    case 'next':
      return {overlay: o, commands: [{type: 'playNext'}]};
  }
};

const dispatchPress = (
  o: OverlayState,
  s: PlayerUiState,
  key: UiKey,
  phase: KeyPhase,
  buttons: readonly ButtonId[],
): DispatchResult => {
  // Rule 2: prompts. Seeking is blocked while one shows.
  const prompt = dispatchPrompt(o, s, key);
  if (prompt) {
    return prompt;
  }

  const sheetLayer = o.layer === 'options' || o.layer === 'chapters';

  // Rule 3: a pending seek.
  if (s.seekPreviewSec !== null) {
    const keep = (cmds: PlayerCommand[]) => result(o, cmds, true, true);
    if (key === 'select') {
      return keep([{type: 'commitSeek'}]);
    }
    if (key === 'back') {
      return keep([{type: 'cancelSeek'}]);
    }
    if (key === 'playpause') {
      return keep(
        s.paused
          ? [{type: 'commitSeek'}, {type: 'togglePlay'}]
          : [{type: 'commitSeek'}],
      );
    }
    if (key === 'left' || key === 'right') {
      const overlay: OverlayState =
        o.layer === 'hidden' ? {...o, layer: 'peek'} : o;
      return result(
        overlay,
        [{type: 'seekStep', direction: dirOf(key) as 1 | -1, phase}],
        true,
        overlay.layer === 'controls',
      );
    }
    if (key === 'up' || key === 'down' || isMenu(key)) {
      return result(o);
    }
  }

  // Rule 4: Menu or more toggles the options sheet.
  if (isMenu(key)) {
    if (phase === 'repeat') {
      return result(o);
    }
    const overlay =
      o.layer === 'options' ? openControls(o) : openSheet(o, o.sheetSection);
    return result(overlay, [], true, true);
  }

  // Rule 5: Play/Pause works in every layer.
  if (key === 'playpause') {
    return result(o, [{type: 'togglePlay'}], true, o.layer === 'controls');
  }

  // Rule 6: Rewind and Fast forward.
  if (isTransport(key)) {
    if (sheetLayer) {
      return result(o);
    }
    if (!s.live) {
      if (phase === 'repeat') {
        return result(o);
      }
      const direction = dirOf(key) as 1 | -1;
      const overlay: OverlayState =
        o.layer === 'hidden' ? {...o, layer: 'peek'} : o;
      return result(
        overlay,
        [{type: 'transportTap', direction}],
        true,
        overlay.layer === 'controls',
      );
    }
  }

  // Rule 7: live channel changes, with no sheet open.
  if (s.live && o.layer !== 'options') {
    const direction =
      key === 'up' || key === 'channel_up'
        ? 1
        : key === 'down' || key === 'channel_down'
        ? -1
        : 0;
    if (direction !== 0) {
      // Like today's handler, a channel change brings the banner back.
      const overlay =
        o.layer === 'hidden' || o.layer === 'peek' ? openControls(o) : o;
      return result(overlay, [{type: 'changeChannel', direction}], true, true);
    }
  }

  // Rule 8: by layer.
  switch (o.layer) {
    case 'hidden':
    case 'peek':
      if ((key === 'left' || key === 'right') && !s.live) {
        return result({...o, layer: 'peek'}, [
          {type: 'seekStep', direction: dirOf(key) as 1 | -1, phase},
        ]);
      }
      if (key === 'back') {
        return result(o, [{type: 'askStop'}]);
      }
      if (
        key === 'up' ||
        key === 'down' ||
        key === 'select' ||
        key === 'info'
      ) {
        return result(openControls(o), [], true, true);
      }
      return result(o);

    case 'controls':
      if (key === 'back') {
        return result({...o, layer: 'hidden', focus: 'seekbar'});
      }
      if (o.focus === 'seekbar' || s.live) {
        if ((key === 'left' || key === 'right') && !s.live) {
          return result(
            o,
            [{type: 'seekStep', direction: dirOf(key) as 1 | -1, phase}],
            true,
            true,
          );
        }
        if (key === 'down' && !s.live) {
          const play = buttons.indexOf('playPause');
          return result(
            {...o, focus: 'buttons', buttonIndex: play === -1 ? 0 : play},
            [],
            true,
            true,
          );
        }
        if (key === 'select') {
          return result(o, [{type: 'togglePlay'}], true, true);
        }
        return result(o, [], true, key === 'up' || key === 'info');
      }
      // Buttons focused.
      if (key === 'left' || key === 'right') {
        const last = Math.max(0, buttons.length - 1);
        const from = Math.min(o.buttonIndex, last);
        const buttonIndex = Math.min(last, Math.max(0, from + dirOf(key)));
        return result({...o, buttonIndex}, [], true, true);
      }
      if (key === 'up') {
        return result({...o, focus: 'seekbar'}, [], true, true);
      }
      if (key === 'select') {
        const id = buttons[Math.min(o.buttonIndex, buttons.length - 1)];
        if (id === undefined) {
          return result(o, [], true, true);
        }
        const pressed = pressButton(o, id);
        return result(
          pressed.overlay,
          pressed.commands,
          true,
          pressed.overlay.layer === 'controls',
        );
      }
      return result(o, [], true, true);

    case 'options':
      if (key === 'back') {
        return o.sheetPane === 'choices'
          ? result({...o, sheetPane: 'rail'})
          : result(openControls(o));
      }
      return owned(o);

    case 'chapters':
      if (key === 'back') {
        const chapters = buttons.indexOf('chapters');
        return result({
          ...o,
          layer: 'controls',
          focus: 'buttons',
          buttonIndex: chapters === -1 ? o.buttonIndex : chapters,
        });
      }
      return owned(o);
  }
};

/**
 * The pure key dispatcher. Given the overlay state, the player state and one
 * key event, says what the overlay becomes and which commands to send.
 */
export const dispatchKey = (
  o: OverlayState,
  s: PlayerUiState,
  key: UiKey,
  phase: KeyPhase,
  buttons: readonly ButtonId[],
): DispatchResult => {
  // Rule 1: a seek key's release ends acceleration; nothing else reacts.
  if (phase === 'release') {
    return isSeekKey(key)
      ? result(o, [
          {type: 'seekStep', direction: dirOf(key) as 1 | -1, phase: 'release'},
        ])
      : result(o);
  }
  const out = dispatchPress(o, s, key, phase, buttons);
  // A held Select arrives as repeats and must not act again.
  if (phase === 'repeat' && key === 'select' && out.handled) {
    return result(o);
  }
  return out;
};
