import {useEffect, useRef, useState} from 'react';
import {
  useHideSplashScreenCallback,
  usePreventHideSplashScreen,
} from '@amazon-devices/react-native-kepler';
import {trace} from '../services/logging/trace';
import {markLaunchSettled} from '../services/startup/afterLaunch';
import {SPLASH_CAP_MS, SplashInputs, shouldHideSplash} from './splashGate';

export type SplashHoldInput = Omit<SplashInputs, 'msSinceHomeMount'> & {
  /** When Home first mounted (Date.now()), or null before that. */
  homeMountedAt: number | null;
};

/**
 * Holds the Vega launch splash from app start and lets it go once, when
 * shouldHideSplash says so. The first screen the app lands on decides the
 * rule; later navigation never brings the hold back. Hiding on Home is the
 * fully-drawn moment for the launch KPI, and what releases the work held
 * back until after the launch (services/startup/afterLaunch).
 */
export const useSplashHold = ({
  homeMountedAt,
  ...parts
}: SplashHoldInput): void => {
  usePreventHideSplashScreen();
  const hide = useHideSplashScreenCallback();
  const hidden = useRef(false);
  const landed = useRef<SplashInputs['landing']>('pending');
  if (landed.current === 'pending' && parts.landing !== 'pending') {
    landed.current = parts.landing;
  }
  const landing = landed.current;
  // Re-renders at the cap so a Home that never gets ready still lets go.
  const [capReached, setCapReached] = useState(false);
  const ready = shouldHideSplash({
    ...parts,
    landing,
    msSinceHomeMount:
      homeMountedAt === null
        ? null
        : capReached
        ? SPLASH_CAP_MS
        : Date.now() - homeMountedAt,
  });

  useEffect(() => {
    if (hidden.current) {
      return;
    }
    if (ready) {
      hidden.current = true;
      if (landing === 'home') {
        trace('home.fullyDrawn', capReached ? 'cap' : 'ready');
      } else {
        trace('launch.splashHidden', landing);
      }
      hide();
      // Work held back for the launch (telemetry, probes) can start now.
      markLaunchSettled();
      return;
    }
    if (homeMountedAt === null) {
      return;
    }
    const timer = setTimeout(
      () => setCapReached(true),
      Math.max(0, homeMountedAt + SPLASH_CAP_MS - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [capReached, hide, homeMountedAt, landing, ready]);
};
