/**
 * When the launch splash lets go. On Home it waits until the menu, the hero
 * and the first rows can all appear together, so nothing pops in after it;
 * a slow server only holds it for SPLASH_CAP_MS from Home's mount. A startup
 * library holds it until its first page has drawn, again for SPLASH_CAP_MS at
 * most. A fresh install holds it for FRESH_SPLASH_MS, then hands over to
 * onboarding. Anywhere else (onboarding) it goes as soon as that is known. A launch that never finds out where it lands gives up after
 * BOOTSTRAP_CAP_MS (useSplashHold), and the viewer gets Retry.
 */
export const SPLASH_CAP_MS = 3000;
export const FRESH_SPLASH_MS = 1500;
export const BOOTSTRAP_CAP_MS = 15000;

export interface SplashInputs {
  /**
   * Where the app opens: not yet known, Home, a startup library, a fresh
   * install, or any other screen.
   */
  landing: 'pending' | 'home' | 'library' | 'fresh' | 'other';
  menuReady: boolean;
  /** 'none' when Home has no hero to draw. */
  heroReady: 'pending' | 'drawn' | 'none';
  rowsReady: boolean;
  /** The startup library's first page is on screen. */
  libraryReady: boolean;
  /** Null until Home has mounted. */
  msSinceHomeMount: number | null;
  /** Null until the landing is known. */
  msSinceLanded: number | null;
}

export const shouldHideSplash = ({
  landing,
  menuReady,
  heroReady,
  rowsReady,
  libraryReady,
  msSinceHomeMount,
  msSinceLanded,
}: SplashInputs): boolean => {
  if (landing === 'pending') {
    return false;
  }
  if (landing === 'other') {
    return true;
  }
  if (landing === 'fresh') {
    return msSinceLanded !== null && msSinceLanded >= FRESH_SPLASH_MS;
  }
  if (landing === 'library') {
    return (
      libraryReady || (msSinceLanded !== null && msSinceLanded >= SPLASH_CAP_MS)
    );
  }
  if (menuReady && heroReady !== 'pending' && rowsReady) {
    return true;
  }
  return msSinceHomeMount !== null && msSinceHomeMount >= SPLASH_CAP_MS;
};
