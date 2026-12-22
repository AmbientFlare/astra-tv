import * as React from 'react';
import {act, render} from '@testing-library/react-native';
import {startLaunchReads} from '../src/services/startup/launchReads';
import {App} from '../src/App';
import {
  AFTER_LAUNCH_DELAY_MS,
  markLaunchSettled,
  resetLaunchSettled,
} from '../src/services/startup/afterLaunch';
import {startDiagnostics} from '../src/services/startup/diagnostics';
import {startTailnetIfEnabled} from '../src/services/tailnet';
import {startCrashCapture} from '../src/services/telemetry';

// Only the app's own launch work is under test; the screens are not.
jest.mock('../src/navigation', () => ({RootNavigator: () => null}));
jest.mock('../src/services/startup/diagnostics', () => ({
  startDiagnostics: jest.fn(),
}));
jest.mock('../src/services/telemetry', () => ({
  startCrashCapture: jest.fn(async () => undefined),
  telemetryAppState: jest.fn(),
}));
jest.mock('../src/services/tailnet', () => ({
  startTailnetIfEnabled: jest.fn(async () => undefined),
}));

beforeEach(() => {
  jest.useFakeTimers();
  resetLaunchSettled();
  jest.clearAllMocks();
});
afterEach(() => {
  resetLaunchSettled();
  jest.useRealTimers();
});

it('starts Tailscale and crash capture at once but waits for Home to draw before telemetry', () => {
  startLaunchReads();
  expect(startTailnetIfEnabled).toHaveBeenCalledTimes(1);
  render(<App />);
  expect(startTailnetIfEnabled).toHaveBeenCalledTimes(1);
  expect(startCrashCapture).toHaveBeenCalledTimes(1);
  expect(startDiagnostics).not.toHaveBeenCalled();

  act(() => {
    markLaunchSettled();
    jest.advanceTimersByTime(AFTER_LAUNCH_DELAY_MS);
  });
  expect(startDiagnostics).toHaveBeenCalledTimes(1);
});
