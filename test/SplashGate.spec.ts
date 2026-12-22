import {
  FRESH_SPLASH_MS,
  shouldHideSplash,
  SPLASH_CAP_MS,
  type SplashInputs,
} from '../src/navigation/splashGate';

const ready: SplashInputs = {
  landing: 'home',
  menuReady: true,
  heroReady: 'drawn',
  rowsReady: true,
  libraryReady: false,
  msSinceHomeMount: 100,
  msSinceLanded: 100,
};

const nothingReady: SplashInputs = {
  landing: 'home',
  menuReady: false,
  heroReady: 'pending',
  rowsReady: false,
  libraryReady: false,
  msSinceHomeMount: 0,
  msSinceLanded: 0,
};

describe('shouldHideSplash', () => {
  it('hides once the menu, hero and rows are all ready', () => {
    expect(shouldHideSplash(ready)).toBe(true);
  });

  it('holds while the menu is not ready', () => {
    expect(shouldHideSplash({...ready, menuReady: false})).toBe(false);
  });

  it('holds while the hero is still drawing', () => {
    expect(shouldHideSplash({...ready, heroReady: 'pending'})).toBe(false);
  });

  it('holds while the rows are not ready', () => {
    expect(shouldHideSplash({...ready, rowsReady: false})).toBe(false);
  });

  it('counts a Home with no hero as ready', () => {
    expect(shouldHideSplash({...ready, heroReady: 'none'})).toBe(true);
  });

  it('holds at 2999 ms and gives up at the 3000 ms cap', () => {
    expect(SPLASH_CAP_MS).toBe(3000);
    expect(shouldHideSplash({...nothingReady, msSinceHomeMount: 2999})).toBe(
      false,
    );
    expect(shouldHideSplash({...nothingReady, msSinceHomeMount: 3000})).toBe(
      true,
    );
  });

  it('hides at once when the app lands somewhere other than Home', () => {
    expect(
      shouldHideSplash({
        ...nothingReady,
        landing: 'other',
        msSinceHomeMount: null,
      }),
    ).toBe(true);
  });

  it('holds while it is not yet known where the app lands', () => {
    expect(
      shouldHideSplash({...ready, landing: 'pending', msSinceHomeMount: null}),
    ).toBe(false);
  });

  it('holds a fresh install for 1.5 s once it is known, then hands over', () => {
    expect(FRESH_SPLASH_MS).toBe(1500);
    const fresh: SplashInputs = {
      ...nothingReady,
      landing: 'fresh',
      msSinceHomeMount: null,
    };
    expect(shouldHideSplash({...fresh, msSinceLanded: 1499})).toBe(false);
    expect(shouldHideSplash({...fresh, msSinceLanded: 1500})).toBe(true);
  });

  it('holds a startup library until it has drawn, or for 3 s after it lands', () => {
    const library: SplashInputs = {
      ...nothingReady,
      landing: 'library',
      msSinceHomeMount: null,
      msSinceLanded: 100,
    };
    expect(shouldHideSplash(library)).toBe(false);
    expect(shouldHideSplash({...library, libraryReady: true})).toBe(true);
    expect(shouldHideSplash({...library, msSinceLanded: 2999})).toBe(false);
    expect(shouldHideSplash({...library, msSinceLanded: 3000})).toBe(true);
  });
});
