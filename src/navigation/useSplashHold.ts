import {useCallback, useEffect, useRef, useState} from 'react';
import {
  useHideSplashScreenCallback,
  usePreventHideSplashScreen,
} from '@amazon-devices/react-native-kepler';
import {trace} from '../services/logging/trace';
import {markLaunchSettled} from '../services/startup/afterLaunch';
import {
  BOOTSTRAP_CAP_MS,
  FRESH_SPLASH_MS,
  SPLASH_CAP_MS,
  SplashInputs,
  shouldHideSplash,
} from './splashGate';

/** How long the native splash takes to fade out (AstraSplashViewManager). */
export const SPLASH_FADE_MS = 400;
/** The system splash goes by then even if the native picture never reports. */
export const SYSTEM_SPLASH_FALLBACK_MS = 2000;
// A little past the fade: a native view unmounted mid-fade never reports
// onHidden, so this does not wait for it.
const UNMOUNT_AFTER_MS = SPLASH_FADE_MS + 100;

export type SplashHoldInput = Omit<
  SplashInputs,
  'msSinceHomeMount' | 'msSinceLanded'
> & {
  /** When Home first mounted (Date.now()), or null before that. */
  homeMountedAt: number | null;
};

export interface SplashHold {
  /** The native splash covers the app; false starts its fade. */
  shown: boolean;
  /** Keep the native splash mounted; false once its fade is over. */
  mounted: boolean;
  /** The launch never found out where it lands within BOOTSTRAP_CAP_MS. */
  timedOut: boolean;
  /** The native picture is on screen. */
  onShown: () => void;
  /** The native fade has ended. */
  onHidden: () => void;
}

/**
 * Holds the Vega system splash from app start, then hands over to the native
 * launch splash (LaunchSplash): the system splash is hidden once the native
 * picture is on screen, so the swap cannot be seen. The native splash then
 * fades once, when shouldHideSplash says so. The first screen the app lands
 * on decides the rule; later navigation never brings it back. That fade on
 * Home is the fully-drawn moment for the launch KPI, and what releases the
 * work held back until after the launch (services/startup/afterLaunch).
 */
export const useSplashHold = ({
  homeMountedAt,
  ...parts
}: SplashHoldInput): SplashHold => {
  usePreventHideSplashScreen();
  const hide = useHideSplashScreenCallback();
  const hideRef = useRef(hide);
  hideRef.current = hide;
  const systemHidden = useRef(false);
  const hideSystem = useCallback(() => {
    if (!systemHidden.current) {
      systemHidden.current = true;
      hideRef.current();
    }
  }, []);

  const landed = useRef<SplashInputs['landing']>('pending');
  const landedAt = useRef<number | null>(null);
  if (landed.current === 'pending' && parts.landing !== 'pending') {
    landed.current = parts.landing;
    landedAt.current = Date.now();
  }
  const landing = landed.current;
  // Re-renders at each cap so a screen that never gets ready still lets go.
  const [capReached, setCapReached] = useState(false);
  // How long the landing has been held once its timer fired.
  const [heldFor, setHeldFor] = useState(0);
  const [timedOut, setTimedOut] = useState(false);
  const [shown, setShown] = useState(true);
  const [mounted, setMounted] = useState(true);
  const ready =
    timedOut ||
    shouldHideSplash({
      ...parts,
      landing,
      msSinceHomeMount:
        homeMountedAt === null
          ? null
          : capReached
          ? SPLASH_CAP_MS
          : Date.now() - homeMountedAt,
      msSinceLanded:
        landedAt.current === null
          ? null
          : Math.max(heldFor, Date.now() - landedAt.current),
    });

  useEffect(() => {
    const timer = setTimeout(hideSystem, SYSTEM_SPLASH_FALLBACK_MS);
    return () => clearTimeout(timer);
  }, [hideSystem]);

  useEffect(() => {
    if (!shown) {
      return;
    }
    const timer = setTimeout(() => setTimedOut(true), BOOTSTRAP_CAP_MS);
    return () => clearTimeout(timer);
  }, [shown]);

  useEffect(() => {
    if (!shown) {
      return;
    }
    if (ready) {
      setShown(false);
      if (timedOut) {
        trace('launch.splashHidden', 'cap');
      } else if (landing === 'home') {
        trace('home.fullyDrawn', capReached ? 'cap' : 'ready');
      } else {
        trace('launch.splashHidden', landing);
      }
      hideSystem();
      // Work held back for the launch (telemetry, probes) can start now.
      markLaunchSettled();
      return;
    }
    const timers: Array<ReturnType<typeof setTimeout>> = [];
    if (homeMountedAt !== null) {
      timers.push(
        setTimeout(
          () => setCapReached(true),
          Math.max(0, homeMountedAt + SPLASH_CAP_MS - Date.now()),
        ),
      );
    }
    const hold =
      landing === 'fresh'
        ? FRESH_SPLASH_MS
        : landing === 'library'
        ? SPLASH_CAP_MS
        : null;
    if (hold !== null && landedAt.current !== null) {
      timers.push(
        setTimeout(
          () => setHeldFor(hold),
          Math.max(0, landedAt.current + hold - Date.now()),
        ),
      );
    }
    return () => timers.forEach(clearTimeout);
  }, [capReached, hideSystem, homeMountedAt, landing, ready, shown, timedOut]);

  useEffect(() => {
    if (shown || !mounted) {
      return;
    }
    const timer = setTimeout(() => setMounted(false), UNMOUNT_AFTER_MS);
    return () => clearTimeout(timer);
  }, [mounted, shown]);

  const onHidden = useCallback(() => setMounted(false), []);
  return {shown, mounted, timedOut, onShown: hideSystem, onHidden};
};
