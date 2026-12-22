import {useEffect, useRef} from 'react';
import {
  useKeplerBackHandler,
  useTVEventHandler,
} from '@amazon-devices/react-native-kepler';
import {normalizeKeyEvent} from '../../hooks/useRemoteInput';
import {audioIdleGate} from '../../services/audioIdleGate';
import type {OnboardingKey} from './dispatch';

const KEYS: ReadonlyArray<string> = ['up', 'down', 'left', 'right', 'select'];

/**
 * Remote keys for the onboarding screen, filtered as Settings filters them.
 * Back comes through the Kepler back handler and is consumed: it closes the
 * system keyboard while typing, otherwise it goes to `press`. While typing
 * the keyboard owns every other key. While paused (something is drawn over
 * the screen) the screen takes no keys and leaves Back to the app.
 */
export function useOnboardingKeys(
  press: (key: OnboardingKey) => void,
  typing: boolean,
  closeKeyboard: () => void,
  paused = false,
) {
  const keplerBackHandler = useKeplerBackHandler();
  const latest = useRef({press, typing, closeKeyboard, paused});
  latest.current = {press, typing, closeKeyboard, paused};

  useEffect(() => {
    const subscription = keplerBackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        if (latest.current.paused) return false;
        if (latest.current.typing) latest.current.closeKeyboard();
        else latest.current.press('back');
        return true;
      },
    );
    return () => subscription.remove();
  }, [keplerBackHandler]);

  useTVEventHandler((event) => {
    if (
      latest.current.paused ||
      latest.current.typing ||
      event?.eventKeyAction === 1 ||
      event?.eventType?.endsWith('_up') ||
      audioIdleGate.consumeInput()
    )
      return;
    const key = normalizeKeyEvent(event?.eventType?.replace(/_down$/, ''));
    if (key && KEYS.includes(key)) latest.current.press(key as OnboardingKey);
  });
}
