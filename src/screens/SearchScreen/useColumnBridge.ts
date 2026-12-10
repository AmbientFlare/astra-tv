import {useCallback, useRef} from 'react';

interface Target {
  requestTVFocus?: () => void;
}

/**
 * Carries focus across the gap between the letters and the pane. The device
 * does not land on an empty focus guide, so two focusable strips sit in the
 * gap: Right from a key reaches the one by the letters, which passes focus
 * on to the pane; Left from the pane reaches the one by the pane, which
 * hands focus back to the last key used.
 */
export const useColumnBridge = () => {
  const lastKey = useRef<Target | null>(null);

  const onKeyFocus = useCallback((node: Target | null) => {
    lastKey.current = node;
  }, []);

  const returnToKey = useCallback(() => {
    lastKey.current?.requestTVFocus?.();
  }, []);

  const toPane = useCallback((pane: Target | null) => {
    (pane ?? lastKey.current)?.requestTVFocus?.();
  }, []);

  return {onKeyFocus, toPane, returnToKey};
};
