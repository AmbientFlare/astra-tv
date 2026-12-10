import {
  AFTER_LAUNCH_CAP_MS,
  AFTER_LAUNCH_DELAY_MS,
  afterLaunch,
  markLaunchSettled,
  resetLaunchSettled,
} from '../src/services/startup/afterLaunch';

beforeEach(() => {
  jest.useFakeTimers();
  resetLaunchSettled();
});
afterEach(() => {
  resetLaunchSettled();
  jest.useRealTimers();
});

it('holds work until Home has drawn, then a little longer', () => {
  const task = jest.fn();
  afterLaunch(task);
  jest.advanceTimersByTime(AFTER_LAUNCH_CAP_MS - 1);
  expect(task).not.toHaveBeenCalled();

  markLaunchSettled();
  jest.advanceTimersByTime(AFTER_LAUNCH_DELAY_MS - 1);
  expect(task).not.toHaveBeenCalled();
  jest.advanceTimersByTime(1);
  expect(task).toHaveBeenCalledTimes(1);

  // Drawing again (a later Home) runs nothing twice.
  markLaunchSettled();
  jest.runOnlyPendingTimers();
  expect(task).toHaveBeenCalledTimes(1);
});

it('runs work asked for after the launch straight away', () => {
  markLaunchSettled();
  jest.runOnlyPendingTimers();
  const task = jest.fn();
  afterLaunch(task);
  expect(task).not.toHaveBeenCalled();
  jest.advanceTimersByTime(0);
  expect(task).toHaveBeenCalledTimes(1);
});

it('drops work that was cancelled before it ran', () => {
  const kept = jest.fn();
  const dropped = jest.fn();
  afterLaunch(kept);
  const cancel = afterLaunch(dropped);
  cancel();
  markLaunchSettled();
  jest.runOnlyPendingTimers();
  expect(kept).toHaveBeenCalledTimes(1);
  expect(dropped).not.toHaveBeenCalled();
});

it('runs the work anyway if the launch never reports drawn', () => {
  const task = jest.fn();
  afterLaunch(task);
  jest.advanceTimersByTime(AFTER_LAUNCH_CAP_MS);
  jest.runOnlyPendingTimers();
  expect(task).toHaveBeenCalledTimes(1);
});

it('keeps running the rest when one piece of work throws', () => {
  const later = jest.fn();
  afterLaunch(() => {
    throw new Error('probe failed');
  });
  afterLaunch(later);
  markLaunchSettled();
  jest.runOnlyPendingTimers();
  expect(later).toHaveBeenCalledTimes(1);
});
