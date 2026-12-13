import {act, renderHook} from '@testing-library/react-native';
import {
  useHideSplashScreenCallback,
  usePreventHideSplashScreen,
} from '@amazon-devices/react-native-kepler';
import {SPLASH_CAP_MS} from '../src/navigation/splashGate';
import {SplashHoldInput, useSplashHold} from '../src/navigation/useSplashHold';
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
  homeMountedAt: null,
};

const hold = (input: SplashHoldInput) =>
  renderHook((props: SplashHoldInput) => useSplashHold(props), {
    initialProps: input,
  });

it('keeps the splash up from the start', () => {
  hold(waiting);
  expect(usePreventHideSplashScreen).toHaveBeenCalled();
  expect(hide).not.toHaveBeenCalled();
});

it('hides once when the menu, the hero and the first rows are all ready', () => {
  const {rerender} = hold(waiting);
  const mounted = {
    ...waiting,
    landing: 'home' as const,
    homeMountedAt: Date.now(),
  };
  rerender(mounted);
  rerender({...mounted, menuReady: true, rowsReady: true});
  expect(hide).not.toHaveBeenCalled();
  rerender({...mounted, menuReady: true, rowsReady: true, heroReady: 'drawn'});
  expect(hide).toHaveBeenCalledTimes(1);
  expect(getTraces().map(({label}) => label)).toContain('home.fullyDrawn');
});

it('hides 3 s after Home mounts when nothing is ready', () => {
  const {rerender} = hold(waiting);
  rerender({...waiting, landing: 'home', homeMountedAt: Date.now()});
  act(() => {
    jest.advanceTimersByTime(SPLASH_CAP_MS - 1);
  });
  expect(hide).not.toHaveBeenCalled();
  act(() => {
    jest.advanceTimersByTime(1);
  });
  expect(hide).toHaveBeenCalledTimes(1);
});

it('hides at once when the app opens on setup', () => {
  const {rerender} = hold(waiting);
  rerender({...waiting, landing: 'other'});
  expect(hide).toHaveBeenCalledTimes(1);
});

it('never hides twice', () => {
  const {rerender} = hold({...waiting, landing: 'other'});
  rerender({...waiting, landing: 'home', homeMountedAt: Date.now()});
  rerender({
    ...waiting,
    landing: 'home',
    menuReady: true,
    rowsReady: true,
    heroReady: 'none',
    homeMountedAt: Date.now(),
  });
  act(() => {
    jest.advanceTimersByTime(SPLASH_CAP_MS * 2);
  });
  expect(hide).toHaveBeenCalledTimes(1);
});

it('lets the deferred launch work start once Home has drawn', () => {
  const {rerender} = hold(waiting);
  const mounted = {
    ...waiting,
    landing: 'home' as const,
    homeMountedAt: Date.now(),
  };
  rerender(mounted);
  rerender({...mounted, menuReady: true, rowsReady: true});
  expect(markLaunchSettled).not.toHaveBeenCalled();
  rerender({...mounted, menuReady: true, rowsReady: true, heroReady: 'drawn'});
  expect(markLaunchSettled).toHaveBeenCalledTimes(1);
});

it('lets the deferred launch work start when the app opens elsewhere', () => {
  const {rerender} = hold(waiting);
  expect(markLaunchSettled).not.toHaveBeenCalled();
  rerender({...waiting, landing: 'other'});
  expect(markLaunchSettled).toHaveBeenCalledTimes(1);
});
