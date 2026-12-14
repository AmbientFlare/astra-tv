import React from 'react';
import {fireEvent, render, waitFor} from '@testing-library/react-native';
import {SettingsScreen} from '../src/screens/SettingsScreen';
import {defaultUserPreferences} from '../src/services/storage';
import {serverCapabilityKey} from '../src/services/serverCapabilities';
import {getItems, getLibraries} from '../src/services/jellyfin';
import {
  chooseSettingsValue,
  settingsProps,
  openSettingsSection,
  selectSetting,
  settingRows,
} from './settingsNativeMock';

jest.mock('@amazon-devices/react-native-kepler', () => {
  const ReactNative = require('react-native');
  const ReactActual = require('react');
  return {
    AsyncStorage: {
      getItem: jest.fn(async () => null),
      setItem: jest.fn(async () => undefined),
      removeItem: jest.fn(async () => undefined),
    },
    TVFocusGuideView: (props: Record<string, unknown>) =>
      ReactActual.createElement(ReactNative.View, props),
    useKeplerBackHandler: jest.fn(() => ({
      addEventListener: jest.fn(() => ({remove: jest.fn()})),
    })),
    useTVEventHandler: jest.fn(),
  };
});

jest.mock('../src/services/audioIdleGate', () => ({
  audioIdleGate: {consumeInput: jest.fn(() => false), deactivate: jest.fn()},
}));

jest.mock('../src/services/jellyfin', () => ({
  ...jest.requireActual('../src/services/jellyfin'),
  getLibraries: jest.fn(async () => [
    {id: 'library-1', name: 'Sample Movies', type: 'movies'},
  ]),
  getItems: jest.fn(async () => []),
}));

const profile = {
  accessToken: 'test-token',
  id: 'profile-1',
  lastUsed: 1,
  name: 'Sample Server',
  serverType: 'jellyfin' as const,
  serverUrl: 'https://example.invalid',
  userId: 'user-1',
};

afterEach(() => {
  jest
    .mocked(getLibraries)
    .mockReset()
    .mockResolvedValue([
      {id: 'library-1', name: 'Sample Movies', type: 'movies'},
    ]);
  jest.mocked(getItems).mockReset().mockResolvedValue([]);
});

describe('Appearance settings', () => {
  it('renders the four appearance settings and cycles/saves the accent', async () => {
    const onPreferencesChanged = jest.fn();
    const screen = render(
      <SettingsScreen
        serverProfile={profile}
        onPreferencesChanged={onPreferencesChanged}
      />,
    );
    await openSettingsSection(screen, 2);

    const labels = settingRows(settingsProps(screen).model).map(
      (row) => row[2],
    );
    for (const label of [
      'Startup screen',
      'Spoiler protection',
      'Technical badges',
      'Accent colour',
    ]) {
      expect(labels).toContain(label);
    }
    expect(labels).not.toContain('Navigation layout');
    expect(labels).not.toContain('Home header style');

    await chooseSettingsValue(screen, 'Accent colour', 'Emerald');
    await waitFor(() => {
      expect(onPreferencesChanged).toHaveBeenLastCalledWith(
        expect.objectContaining({accentColor: 'emerald'}),
      );
    });
    expect(getLibraries).toHaveBeenCalledWith(
      profile.serverUrl,
      profile.accessToken,
      profile.userId,
    );
  });

  it('offers Home and fetched visible libraries as startup choices', async () => {
    const onPreferencesChanged = jest.fn();
    const screen = render(
      <SettingsScreen
        serverProfile={profile}
        onPreferencesChanged={onPreferencesChanged}
      />,
    );
    await openSettingsSection(screen, 2);
    await waitFor(() => expect(getLibraries).toHaveBeenCalled());
    await chooseSettingsValue(screen, 'Startup screen', 'Sample Movies');
    await waitFor(() => {
      expect(onPreferencesChanged).toHaveBeenLastCalledWith(
        expect.objectContaining({startupScreen: 'library-1'}),
      );
    });
    expect(defaultUserPreferences.startupScreen).toBe('home');
  });

  it('loads collections for Home rows and shows a useful empty state', async () => {
    jest.mocked(getLibraries).mockClear();
    const screen = render(<SettingsScreen serverProfile={profile} />);
    await openSettingsSection(screen, 2);
    await selectSetting(screen, 'Home rows');

    await waitFor(() => {
      expect(
        screen.getByText('No collections or playlists found.'),
      ).toBeTruthy();
    });
    expect(getItems).toHaveBeenCalledWith(
      profile.serverUrl,
      profile.accessToken,
      'library-1',
      profile.userId,
      expect.objectContaining({includeItemTypes: 'BoxSet,Playlist'}),
    );
    expect(getLibraries).toHaveBeenCalledTimes(1);
    expect(screen.queryAllByTestId(/preference-radio-/)).toHaveLength(0);
  });

  it('reuses the settings library request on Rail libraries', async () => {
    jest.mocked(getLibraries).mockClear();
    const screen = render(<SettingsScreen serverProfile={profile} />);
    await openSettingsSection(screen, 2);
    await selectSetting(screen, 'Rail libraries');

    await waitFor(() => {
      expect(screen.getByTestId('rail-library-library-1')).toBeTruthy();
    });
    expect(getLibraries).toHaveBeenCalledTimes(1);
  });

  it('retries a failed shared library load from Rail libraries', async () => {
    jest.mocked(getLibraries).mockClear();
    jest
      .mocked(getLibraries)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce([
        {id: 'library-1', name: 'Sample Movies', type: 'movies'},
      ]);
    const screen = render(<SettingsScreen serverProfile={profile} />);
    await openSettingsSection(screen, 2);
    await selectSetting(screen, 'Rail libraries');
    fireEvent.press(await screen.findByTestId('retry-settings-libraries'));

    await waitFor(() => {
      expect(screen.getByTestId('rail-library-library-1')).toBeTruthy();
    });
    expect(getLibraries).toHaveBeenCalledTimes(2);
  });

  it('looks up collections once per library from Home rows', async () => {
    const found = Array.from({length: 5}, (_, index) => ({
      id: `library-${index}`,
      name: `Library ${index}`,
      type: 'movies',
    }));
    jest.mocked(getLibraries).mockClear().mockResolvedValue(found);
    let activeRequests = 0;
    let maxActiveRequests = 0;
    jest
      .mocked(getItems)
      .mockClear()
      .mockImplementation(async () => {
        activeRequests += 1;
        maxActiveRequests = Math.max(maxActiveRequests, activeRequests);
        await Promise.resolve();
        activeRequests -= 1;
        return [];
      });
    const screen = render(<SettingsScreen serverProfile={profile} />);
    await openSettingsSection(screen, 2);
    await selectSetting(screen, 'Home rows');

    await waitFor(() => expect(getItems).toHaveBeenCalledTimes(found.length));
    expect(getLibraries).toHaveBeenCalledTimes(1);
    expect(getItems).toHaveBeenCalledTimes(5);
    expect(maxActiveRequests).toBeLessThanOrEqual(4);
  });

  it('aborts collection lookups when leaving Home rows', async () => {
    let requestSignal: AbortSignal | undefined;
    jest.mocked(getItems).mockImplementation(
      async (_url, _token, _libraryId, _userId, options) => {
        requestSignal = options?.signal;
        return new Promise(() => undefined);
      },
    );
    const screen = render(<SettingsScreen serverProfile={profile} />);
    await openSettingsSection(screen, 2);
    await selectSetting(screen, 'Home rows');
    await waitFor(() => expect(requestSignal).toBeDefined());

    fireEvent.press(screen.getByTestId('settings-back-button'));
    await waitFor(() => expect(requestSignal?.aborted).toBe(true));
  });

  it('toggles a library out of Home rows for this server', async () => {
    const onPreferencesChanged = jest.fn();
    const screen = render(
      <SettingsScreen
        serverProfile={profile}
        onPreferencesChanged={onPreferencesChanged}
      />,
    );
    await openSettingsSection(screen, 2);
    await selectSetting(screen, 'Home rows');
    const row = await screen.findByTestId('settings-Sample Movies');
    fireEvent.press(row);
    await waitFor(() => {
      expect(onPreferencesChanged).toHaveBeenLastCalledWith(
        expect.objectContaining({
          homeRowHiddenLibraries: {
            [serverCapabilityKey(profile.serverUrl)]: ['library-1'],
          },
        }),
      );
    });
    expect(screen.getByText('Libraries in Home rows')).toBeTruthy();
  });
});
