import {
  shouldHideSplash,
  SPLASH_CAP_MS,
  type SplashInputs,
} from '../src/navigation/splashGate';

const ready: SplashInputs = {
  landing: 'home',
  menuReady: true,
  heroReady: 'drawn',
  rowsReady: true,
  msSinceHomeMount: 100,
};

const nothingReady: SplashInputs = {
  landing: 'home',
  menuReady: false,
  heroReady: 'pending',
  rowsReady: false,
  msSinceHomeMount: 0,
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
});
