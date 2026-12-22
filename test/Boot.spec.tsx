import * as React from 'react';
import {act, render, waitFor} from '@testing-library/react-native';
import {Boot} from '../src/Boot';
import {readStoredLocale} from '../src/i18n';
import {takeLaunchReads} from '../src/services/startup/launchReads';
import {getUserPreferences, readServerProfiles} from '../src/services/storage';
import {applyAccent} from '../src/theme/accent';
import {loadTheme} from '../src/theme/themes';

jest.mock('../src/services/storage', () => ({
  ...jest.requireActual('../src/services/storage'),
  getUserPreferences: jest.fn(async () => ({accentColor: 'sample-accent'})),
  readServerProfiles: jest.fn(async () => []),
}));
jest.mock('../src/i18n', () => ({
  ...jest.requireActual('../src/i18n'),
  readStoredLocale: jest.fn(async () => 'en'),
}));
jest.mock('../src/theme/themes', () => ({loadTheme: jest.fn(async () => {})}));
jest.mock('../src/theme/accent', () => ({applyAccent: jest.fn()}));

// Stands in for the app: the navigator takes the launch reads when it mounts.
jest.mock('../src/App', () => {
  const MockReact = require('react');
  const {Text: MockText} = require('react-native');
  const {
    takeLaunchReads: take,
  } = require('../src/services/startup/launchReads');
  return {
    App: () => {
      MockReact.useEffect(() => {
        take();
      }, []);
      return MockReact.createElement(MockText, {testID: 'app'}, 'app');
    },
  };
});

it('starts the launch reads with the theme and hands them to the app', async () => {
  const screen = render(<Boot />);
  // Requested before the app has loaded.
  expect(readServerProfiles).toHaveBeenCalledTimes(1);
  expect(readStoredLocale).toHaveBeenCalledTimes(1);
  expect(getUserPreferences).toHaveBeenCalledTimes(1);
  expect(loadTheme).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(screen.getByTestId('app')).toBeTruthy());
  expect(applyAccent).toHaveBeenCalledWith('sample-accent');
  // The app's own launch read did not ask storage again.
  expect(readServerProfiles).toHaveBeenCalledTimes(1);
  expect(getUserPreferences).toHaveBeenCalledTimes(1);
  // Once taken, a later launch read (Retry) asks afresh.
  takeLaunchReads();
  expect(readServerProfiles).toHaveBeenCalledTimes(2);
});

it('mounts the navigator when a pre-launch preference read stalls', () => {
  jest.useFakeTimers();
  try {
    jest.mocked(getUserPreferences).mockReturnValueOnce(new Promise(() => undefined));
    const screen = render(<Boot />);
    expect(screen.queryByTestId('app')).toBeNull();
    act(() => {
      jest.advanceTimersByTime(2000);
    });
    expect(screen.getByTestId('app')).toBeTruthy();
  } finally {
    jest.useRealTimers();
  }
});
