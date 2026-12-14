import {act, renderHook} from '@testing-library/react-native';
import {
  useHideSplashScreenCallback,
  usePreventHideSplashScreen,
} from '@amazon-devices/react-native-kepler';
import {
  BOOTSTRAP_CAP_MS,
  FRESH_SPLASH_MS,
  SPLASH_CAP_MS,
} from '../src/navigation/splashGate';
import {
  SPLASH_FADE_MS,
  SYSTEM_SPLASH_FALLBACK_MS,
  SplashHoldInput,
  useSplashHold,
} from '../src/navigation/useSplashHold';
import {getTraces} from '../src/services/logging/trace';
import {markLaunchSettled} from '../src/services/startup/afterLaunch';

jest.mock('../src/services/startup/afterLaunch', () => ({
  markLaunchSettled: jest.fn(),
}));

const hide = jest.fn();

beforeEach(() => {
  jest.useFakeTimers();
  hide.mockClear();
  jest.mocked(markLaunchSettled).mockClear();
  jest.mocked(usePreventHideSplashScreen).mockClear();
  jest.mocked(useHideSplashScreenCallback).mockReturnValue(hide);
});
afterEach(() => jest.useRealTimers());

const waiting: SplashHoldInput = {
  landing: 'pending',
  menuReady: false,
  heroReady: 'pending',
  rowsReady: false,
  libraryReady: false,
  homeMountedAt: null,
};

const hold = (input: SplashHoldInput) =>
  renderHook((props: SplashHoldInput) => useSplashHold(props), {
    initialProps: input,
  });

const atHome = (): SplashHoldInput => ({
  ...waiting,
  landing: 'home',
  homeMountedAt: Date.now(),
});

it('keeps the system splash up from the start, under the native one', () => {
  const {result} = hold(waiting);
  expect(usePreventHideSplashScreen).toHaveBeenCalled();
  expect(hide).not.toHaveBeenCalled();
  expect(result.current.shown).toBe(true);
  expect(result.current.mounted).toBe(true);
});

it('lets the system splash go once the native picture is on screen', () => {
  const {result} = hold(waiting);
  act(() => result.current.onShown());
  expect(hide).toHaveBeenCalledTimes(1);
  // The native splash still covers the app.
  expect(result.current.shown).toBe(true);
  act(() => result.current.onShown());
  act(() => {
    jest.advanceTimersByTime(SYSTEM_SPLASH_FALLBACK_MS);
  });
  expect(hide).toHaveBeenCalledTimes(1);
});

it('lets the system splash go after 2 s when the picture never reports', () => {
  hold(waiting);
  act(() => {
    jest.advanceTimersByTime(SYSTEM_SPLASH_FALLBACK_MS - 1);
  });
  expect(hide).not.toHaveBeenCalled();
  act(() => {
    jest.advanceTimersByTime(1);
  });
  expect(hide).toHaveBeenCalledTimes(1);
});

it('fades once when the menu, the hero and the first rows are all ready', () => {
  const {rerender, result} = hold(waiting);
  const mounted = atHome();
  rerender(mounted);
  rerender({...mounted, menuReady: true, rowsReady: true});
  expect(result.current.shown).toBe(true);
  expect(markLaunchSettled).not.toHaveBeenCalled();
  rerender({...mounted, menuReady: true, rowsReady: true, heroReady: 'drawn'});
  expect(result.current.shown).toBe(false);
  expect(getTraces().map(({label}) => label)).toContain('home.fullyDrawn');
  // The work held back for the launch starts at the same moment.
  expect(markLaunchSettled).toHaveBeenCalledTimes(1);
});

it('fades 3 s after Home mounts when nothing is ready', () => {
  const {rerender, result} = hold(waiting);
  rerender(atHome());
  act(() => {
    jest.advanceTimersByTime(SPLASH_CAP_MS - 1);
  });
  expect(result.current.shown).toBe(true);
  act(() => {
    jest.advanceTimersByTime(1);
  });
  expect(result.current.shown).toBe(false);
});

it('fades at once, and lets the system splash go, when the app opens elsewhere', () => {
  const {rerender, result} = hold(waiting);
  expect(markLaunchSettled).not.toHaveBeenCalled();
  rerender({...waiting, landing: 'other'});
  expect(result.current.shown).toBe(false);
  expect(hide).toHaveBeenCalledTimes(1);
  expect(markLaunchSettled).toHaveBeenCalledTimes(1);
});

it('holds a fresh install for 1.5 s once that is known', () => {
  const {rerender, result} = hold(waiting);
  act(() => {
    jest.advanceTimersByTime(5000);
  });
  rerender({...waiting, landing: 'fresh'});
  act(() => {
    jest.advanceTimersByTime(FRESH_SPLASH_MS - 1);
  });
  expect(result.current.shown).toBe(true);
  act(() => {
    jest.advanceTimersByTime(1);
  });
  expect(result.current.shown).toBe(false);
});

it('never comes back once it has faded', () => {
  const {rerender, result} = hold({...waiting, landing: 'other'});
  rerender(atHome());
  rerender({
    ...atHome(),
    menuReady: true,
    rowsReady: true,
    heroReady: 'none',
  });
  act(() => {
    jest.advanceTimersByTime(BOOTSTRAP_CAP_MS);
  });
  expect(result.current.shown).toBe(false);
  expect(hide).toHaveBeenCalledTimes(1);
  expect(markLaunchSettled).toHaveBeenCalledTimes(1);
});

it('steps aside after 15 s when the launch never finds out where it lands', () => {
  const {result} = hold(waiting);
  act(() => {
    jest.advanceTimersByTime(BOOTSTRAP_CAP_MS - 1);
  });
  expect(result.current.shown).toBe(true);
  expect(result.current.timedOut).toBe(false);
  act(() => {
    jest.advanceTimersByTime(1);
  });
  expect(BOOTSTRAP_CAP_MS).toBe(15000);
  expect(result.current.shown).toBe(false);
  expect(result.current.timedOut).toBe(true);
  expect(markLaunchSettled).toHaveBeenCalledTimes(1);
});

it('is unmounted after the fade, even when onHidden never arrives', () => {
  const {rerender, result} = hold(waiting);
  rerender({...waiting, landing: 'other'});
  act(() => {
    jest.advanceTimersByTime(SPLASH_FADE_MS);
  });
  // Still fading.
  expect(result.current.mounted).toBe(true);
  act(() => {
    jest.advanceTimersByTime(200);
  });
  expect(result.current.mounted).toBe(false);
});

it('is unmounted as soon as the native fade reports it ended', () => {
  const {rerender, result} = hold(waiting);
  rerender({...waiting, landing: 'other'});
  act(() => result.current.onHidden());
  expect(result.current.mounted).toBe(false);
});

it('holds a startup library until it reports it has drawn', () => {
  const {rerender, result} = hold(waiting);
  rerender({...waiting, landing: 'library'});
  act(() => {
    jest.advanceTimersByTime(SPLASH_CAP_MS - 1);
  });
  expect(result.current.shown).toBe(true);
  rerender({...waiting, landing: 'library', libraryReady: true});
  expect(result.current.shown).toBe(false);
  expect(getTraces().map(({label}) => label)).toContain('launch.splashHidden');
});

it('lets a startup library go 3 s after it lands when it never reports', () => {
  const {rerender, result} = hold(waiting);
  rerender({...waiting, landing: 'library'});
  act(() => {
    jest.advanceTimersByTime(SPLASH_CAP_MS - 1);
  });
  expect(result.current.shown).toBe(true);
  act(() => {
    jest.advanceTimersByTime(1);
  });
  expect(result.current.shown).toBe(false);
});
