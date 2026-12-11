import {useEffect, useRef} from 'react';
import type {Layer} from './contract';

/** The controls hide this long after the last key that used them. */
export const CONTROLS_HIDE_MS = 5000;
/** The peek strip fades this long after the preview clears. */
export const PEEK_FADE_MS = 2000;

export interface OverlayTimersInput {
  layer: Layer;
  /**
   * Playback state that keeps the controls open: paused, buffering, starting,
   * finished, or a startup or connection panel.
   */
  playbackPinned: boolean;
  /** A seek is previewed or being applied. Pins controls and peek. */
  seekPending: boolean;
  /** A prompt is on screen. */
  promptShowing: boolean;
  /** Changes with every key that used the controls; restarts the timer. */
  activity: number;
  onHide: () => void;
  /** A preview appeared while hidden. */
  onPeek: () => void;
  hideMs?: number;
  fadeMs?: number;
}

/**
 * The overlay's two timers: 5 s of rest hides the controls, and 2 s after the
 * preview clears the peek strip fades. The layer, not this hook, is the state;
 * the hook only asks for a change when a timer runs out.
 */
export const useOverlayTimers = ({
  layer,
  playbackPinned,
  seekPending,
  promptShowing,
  activity,
  onHide,
  onPeek,
  hideMs = CONTROLS_HIDE_MS,
  fadeMs = PEEK_FADE_MS,
}: OverlayTimersInput): void => {
  // The callbacks come from a new render each time; the timer reads the latest.
  const hideRef = useRef(onHide);
  hideRef.current = onHide;
  const peekRef = useRef(onPeek);
  peekRef.current = onPeek;

  // A preview while hidden is a peek: voice and Media Controls seeks.
  useEffect(() => {
    if (layer === 'hidden' && seekPending) {
      peekRef.current();
    }
  }, [layer, seekPending]);

  const controlsPinned = playbackPinned || seekPending || promptShowing;
  const armed =
    (layer === 'controls' && !controlsPinned) ||
    (layer === 'peek' && !seekPending && !promptShowing);
  const delay = layer === 'peek' ? fadeMs : hideMs;
  useEffect(() => {
    if (!armed) {
      return undefined;
    }
    const timer = setTimeout(() => hideRef.current(), delay);
    return () => clearTimeout(timer);
  }, [armed, delay, layer, activity]);
};
