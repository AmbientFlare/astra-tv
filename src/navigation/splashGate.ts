/**
 * When the launch splash lets go. On Home it waits until the menu, the hero
 * and the first rows can all appear together, so nothing pops in after it;
 * a slow server only holds it for SPLASH_CAP_MS from Home's mount. Anywhere
 * else (setup, a startup library) it goes as soon as that is known.
 */
export const SPLASH_CAP_MS = 3000;

export interface SplashInputs {
  /** Where the app opens: not yet known, Home, or any other screen. */
  landing: 'pending' | 'home' | 'other';
  menuReady: boolean;
  /** 'none' when Home has no hero to draw. */
  heroReady: 'pending' | 'drawn' | 'none';
  rowsReady: boolean;
  /** Null until Home has mounted. */
  msSinceHomeMount: number | null;
}

export const shouldHideSplash = ({
  landing,
  menuReady,
  heroReady,
  rowsReady,
  msSinceHomeMount,
}: SplashInputs): boolean => {
  if (landing === 'pending') {
    return false;
  }
  if (landing === 'other') {
    return true;
  }
  if (menuReady && heroReady !== 'pending' && rowsReady) {
    return true;
  }
  return msSinceHomeMount !== null && msSinceHomeMount >= SPLASH_CAP_MS;
};
