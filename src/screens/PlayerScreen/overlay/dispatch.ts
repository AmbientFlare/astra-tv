import type {
  ButtonId,
  KeyPhase,
  OptionsPanel,
  OverlayState,
  PlayerCommand,
  PlayerUiState,
  UiKey,
} from './contract';
import {chapterTarget, currentChapterIndex} from './chapters';
import {optionsModel, promptModel} from './models';

export interface DispatchResult {
  overlay: OverlayState;
  commands: PlayerCommand[];
  /**
   * False only for a key nothing in the player uses. Focus is virtual
   * everywhere, so no native view takes a key: the player's own keys are
   * always handled here.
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
  const hasChapters = s.chapters.length > 0;
  const row: ButtonId[] = [];
  if (hasChapters) {
    row.push('prevChapter');
  }
  row.push('skipBack', 'playPause', 'skipForward');
  if (hasChapters) {
    row.push('nextChapter');
  }
  row.push('audioSubs');
  row.push('bitrate');
  if (hasChapters) {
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

const clamp = (value: number, max: number) =>
  Math.min(Math.max(0, max), Math.max(0, value));

const dispatchPrompt = (
  o: OverlayState,
  s: PlayerUiState,
  key: UiKey,
): DispatchResult | null => {
  const model = promptModel(s);
  if (!model) {
    return null;
  }
  // Back and Menu keep today's rule for each prompt.
  switch (model.kind) {
    case 'connectionLost':
    case 'startupError':
    case 'handoff':
      if (key === 'back') {
        return result(o, [{type: 'stop'}]);
      }
      break;
    case 'sleeping':
      if (key === 'back') {
        return result(o, [{type: 'stop'}]);
      }
      return key === 'select' || key === 'playpause'
        ? result(o, [{type: 'togglePlay'}])
        : result(o);
    case 'upNext':
      if (key === 'back') {
        return result(o, [{type: 'declineUpNext'}]);
      }
      if (isMenu(key)) {
        return result(o);
      }
      break;
    case 'credits':
      if (key === 'back' || isMenu(key)) {
        return result(o, [{type: 'dismissCredits'}]);
      }
      break;
    case 'exitConfirm':
      if (key === 'back') {
        return result(o, [{type: 'cancelStop'}]);
      }
      break;
  }
  // Prompt keys: Left and Right move the focused button, Select presses it.
  // Everything else is swallowed, Play/Pause included.
  const last = model.buttons.length - 1;
  const index = clamp(o.promptIndex, last);
  if (last >= 0 && (key === 'left' || key === 'right')) {
    return result({...o, promptIndex: clamp(index + dirOf(key), last)});
  }
  if (last >= 0 && key === 'select') {
    return result(o, [model.buttons[index].command]);
  }
  return result(o);
};

const openControls = (o: OverlayState): OverlayState => ({
  ...o,
  layer: 'controls',
  focus: 'seekbar',
});

/**
 * Where closing a panel lands: a panel opened from a button goes back to
 * that button; the Menu pop-up goes back to the seek bar.
 */
const closeOptions = (
  o: OverlayState,
  buttons: readonly ButtonId[],
): OverlayState => {
  const opener: ButtonId | null =
    o.optionsPanel === 'tracks'
      ? 'audioSubs'
      : o.optionsPanel === 'bitrate'
      ? 'bitrate'
      : o.optionsPanel === 'settings'
      ? 'options'
      : null;
  const index = opener === null ? -1 : buttons.indexOf(opener);
  return index === -1
    ? openControls(o)
    : {...o, layer: 'controls', focus: 'buttons', buttonIndex: index};
};

/** The row a column opens on: its selected row, or its first. */
const landingRow = (rows: readonly {selected: boolean}[]) =>
  Math.max(
    0,
    rows.findIndex((row) => row.selected),
  );

/** Opens a panel on its first column's selected row. */
const openOptions = (
  o: OverlayState,
  s: PlayerUiState,
  panel: OptionsPanel,
): OverlayState => ({
  ...o,
  layer: 'options',
  optionsPanel: panel,
  optionsColumn: 0,
  optionsRow: landingRow(optionsModel(s, panel).columns[0].rows),
});

const pressButton = (
  o: OverlayState,
  s: PlayerUiState,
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
    case 'prevChapter':
    case 'nextChapter': {
      const seconds = chapterTarget(
        s.chapters,
        s.positionSec,
        id === 'nextChapter' ? 1 : -1,
      );
      return {
        overlay: o,
        commands: seconds === null ? [] : [{type: 'seekTo', seconds}],
      };
    }
    case 'audioSubs':
      return {overlay: openOptions(o, s, 'tracks'), commands: []};
    case 'bitrate':
      return {overlay: openOptions(o, s, 'bitrate'), commands: []};
    case 'options':
      return {overlay: openOptions(o, s, 'settings'), commands: []};
    case 'chapters':
      return {
        overlay: {
          ...o,
          layer: 'chapters',
          chapterIndex: currentChapterIndex(s.chapters, s.positionSec),
        },
        commands: [],
      };
    case 'next':
      return {overlay: o, commands: [{type: 'playNext'}]};
  }
};

const dispatchOptions = (
  o: OverlayState,
  s: PlayerUiState,
  key: UiKey,
  buttons: readonly ButtonId[],
): DispatchResult => {
  const {columns} = optionsModel(s, o.optionsPanel);
  const column = clamp(o.optionsColumn, columns.length - 1);
  const rows = columns[column].rows;
  const row = clamp(o.optionsRow, rows.length - 1);
  switch (key) {
    case 'back':
      return result(closeOptions(o, buttons), [], true, true);
    case 'up':
    case 'down':
      return result({
        ...o,
        optionsColumn: column,
        optionsRow: clamp(row + (key === 'down' ? 1 : -1), rows.length - 1),
      });
    case 'left':
    case 'right': {
      const next = clamp(column + dirOf(key), columns.length - 1);
      return result({
        ...o,
        optionsColumn: next,
        optionsRow: landingRow(columns[next].rows),
      });
    }
    case 'select': {
      const picked = rows[row];
      if (!picked) {
        return result(o);
      }
      return result(
        picked.closes ? {...o, layer: 'hidden', focus: 'seekbar'} : o,
        [picked.command],
      );
    }
    default:
      return result(o);
  }
};

const dispatchChapters = (
  o: OverlayState,
  s: PlayerUiState,
  key: UiKey,
  buttons: readonly ButtonId[],
): DispatchResult => {
  const last = s.chapters.length - 1;
  const index = clamp(o.chapterIndex, last);
  switch (key) {
    case 'back': {
      const chapters = buttons.indexOf('chapters');
      return result({
        ...o,
        layer: 'controls',
        focus: 'buttons',
        buttonIndex: chapters === -1 ? o.buttonIndex : chapters,
      });
    }
    case 'left':
    case 'right':
      return result({...o, chapterIndex: clamp(index + dirOf(key), last)});
    case 'select': {
      const chapter = s.chapters[index];
      if (!chapter) {
        return result(o);
      }
      return result(
        openControls(o),
        [{type: 'seekTo', seconds: chapter.startSec}],
        true,
        true,
      );
    }
    default:
      return result(o);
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

  const popupLayer = o.layer === 'options' || o.layer === 'chapters';

  // Rule 3: a pending seek. The pop-up and the chapters row own their keys
  // even if a voice or Media Controls seek lands while they are open.
  if (s.seekPreviewSec !== null && !popupLayer) {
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

  // Rule 4: Menu or more toggles the Menu pop-up; any open panel closes.
  if (isMenu(key)) {
    if (phase === 'repeat') {
      return result(o);
    }
    const overlay =
      o.layer === 'options'
        ? closeOptions(o, buttons)
        : openOptions(o, s, 'all');
    return result(overlay, [], true, true);
  }

  // Rule 5: Play/Pause works in every layer.
  if (key === 'playpause') {
    return result(o, [{type: 'togglePlay'}], true, o.layer === 'controls');
  }

  // Rule 6: Rewind and Fast forward.
  if (isTransport(key)) {
    if (popupLayer) {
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

  // Rule 7: live channel changes, with no pop-up open.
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
        const pressed = pressButton(o, s, id);
        return result(
          pressed.overlay,
          pressed.commands,
          true,
          pressed.overlay.layer === 'controls',
        );
      }
      return result(o, [], true, true);

    case 'options':
      return dispatchOptions(o, s, key, buttons);

    case 'chapters':
      return dispatchChapters(o, s, key, buttons);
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
