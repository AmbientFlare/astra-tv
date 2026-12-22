import type {KeyPhase, UiKey} from './overlay/contract';

export type SeekDirection = 1 | -1 | 0;

export interface RemoteKey {
  /** The event type with any `_up` / `_down` suffix removed. */
  key: string;
  /** Which way a transport or directional key seeks; 0 for other keys. */
  seekDirection: SeekDirection;
  /** True for the release half of a press. */
  released: boolean;
  /**
   * A dedicated transport key (rewind, fast-forward, skip). Left and Right
   * are directional and may belong to the media controls instead.
   */
  transport: boolean;
}

const FORWARD_KEYS = ['right', 'forward', 'fast_forward', 'skip_forward'];

// Vega OS 1.3 sends raw key names on RN 0.83; 2.0+ sends normalized ones.
const RAW_KEY_ALIASES: Record<string, string> = {
  enter: 'select',
  fastforward: 'fast_forward',
};
const BACKWARD_KEYS = ['left', 'rewind', 'skip_backward'];

/** Normalises one remote event into the shape the key handler switches on. */
export const classifyRemoteKey = (
  eventType: string | undefined,
  eventKeyAction: number | undefined,
): RemoteKey => {
  const rawKey = eventType ?? '';
  const stripped = rawKey.replace(/_(up|down)$/, '');
  const key = RAW_KEY_ALIASES[stripped] ?? stripped;
  const seekDirection: SeekDirection = FORWARD_KEYS.includes(key)
    ? 1
    : BACKWARD_KEYS.includes(key)
    ? -1
    : 0;
  return {
    key,
    seekDirection,
    released: rawKey.endsWith('_up') || eventKeyAction === 1,
    transport: seekDirection !== 0 && !['left', 'right'].includes(key),
  };
};

// The stick sends the Play/Pause button as `play`.
export const isPlayPauseKey = (key: string): boolean =>
  key === 'playPause' || key === 'playpause' || key === 'play';

export const isMenuKey = (key: string): boolean =>
  key === 'menu' || key === 'context_menu';

const UI_KEYS: Record<string, UiKey> = {
  up: 'up',
  down: 'down',
  left: 'left',
  right: 'right',
  select: 'select',
  back: 'back',
  menu: 'menu',
  context_menu: 'menu',
  more: 'more',
  info: 'info',
  channel_up: 'channel_up',
  channel_down: 'channel_down',
  rewind: 'rewind',
  skip_backward: 'rewind',
  forward: 'forward',
  fast_forward: 'forward',
  skip_forward: 'forward',
};

/**
 * Maps one TV event to the overlay contract's key and phase. The event alone
 * can't tell a press from a repeat (both are eventKeyAction 0), so the caller
 * says whether this key was already down.
 */
export const toUiKey = (
  evt: {eventType?: string; eventKeyAction?: number},
  alreadyDown = false,
): {key: UiKey; phase: KeyPhase} => {
  // classifyRemoteKey strips a trailing _up/_down, which would eat these two.
  const channel =
    evt.eventType === 'channel_up' || evt.eventType === 'channel_down'
      ? evt.eventType
      : undefined;
  if (channel) {
    return {
      key: channel,
      phase:
        evt.eventKeyAction === 1 ? 'release' : alreadyDown ? 'repeat' : 'press',
    };
  }
  const {key, released} = classifyRemoteKey(evt.eventType, evt.eventKeyAction);
  const uiKey: UiKey = isPlayPauseKey(key)
    ? 'playpause'
    : UI_KEYS[key] ?? 'other';
  return {
    key: uiKey,
    phase: released ? 'release' : alreadyDown ? 'repeat' : 'press',
  };
};
