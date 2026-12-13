import React from 'react';
import {act, fireEvent, render, waitFor} from '@testing-library/react-native';
import {
  AsyncStorage,
  useKeplerBackHandler,
} from '@amazon-devices/react-native-kepler';
import {OnboardingScreen} from '../src/screens/Onboarding';
import type {OnboardingFlow} from '../src/screens/Onboarding/flow';
import {
  authenticate,
  authenticateWithQuickConnect,
  connect,
  discoverServers,
  getLibraries,
  initiateQuickConnect,
  isQuickConnectEnabled,
  pollQuickConnect,
} from '../src/services/jellyfin';
import {serverCapabilityKey} from '../src/services/serverCapabilities';
import {ONBOARDING_KEY} from '../src/services/onboarding';
import {
  findTailnetServers,
  tailnetAvailable,
  tailnetStatus,
} from '../src/services/tailnet';
import {dispatchTV, settingsProps, settingsRecords} from './settingsNativeMock';

jest.mock('../src/services/audioIdleGate', () => ({
  audioIdleGate: {consumeInput: jest.fn(() => false), deactivate: jest.fn()},
}));

jest.mock('../src/services/telemetry/playbackStats', () => ({
  ...jest.requireActual('../src/services/telemetry/playbackStats'),
  countUsage: jest.fn(),
}));

jest.mock('../src/services/network', () => ({
  getLocalSubnetPrefixes: jest.fn(async () => ['192.168.1']),
}));

jest.mock('../src/services/tailnet', () => ({
  ...jest.requireActual('../src/services/tailnet'),
  connectTailnet: jest.fn(async () => undefined),
  findTailnetServers: jest.fn(async () => []),
  tailnetAvailable: jest.fn(() => false),
  tailnetNeedsSignIn: jest.fn(() => false),
  tailnetStatus: jest.fn(() => null),
}));

jest.mock('../src/services/jellyfin', () => ({
  ...jest.requireActual('../src/services/jellyfin'),
  authenticate: jest.fn(),
  authenticateWithQuickConnect: jest.fn(),
  connect: jest.fn(),
  discoverServers: jest.fn(),
  getLibraries: jest.fn(),
  initiateQuickConnect: jest.fn(),
  isQuickConnectEnabled: jest.fn(),
  pollQuickConnect: jest.fn(),
}));

const SERVER = {
  id: 'server-1',
  name: 'Den Server',
  address: 'http://192.168.1.20:8096',
};
const INFO = {
  baseUrl: 'http://192.168.1.20:8096',
  id: 'server-1',
  name: 'Den Server',
  version: '10.10.0',
};
const PROFILE = {
  accessToken: 'token-1',
  id: 'server-1:user-1',
  lastUsed: 1,
  name: 'Den Server',
  serverType: 'jellyfin' as const,
  serverUrl: 'http://192.168.1.20:8096',
  userId: 'user-1',
  username: 'viewer',
};
const KEY = serverCapabilityKey(INFO.baseUrl);
const USER_PREFS = 'astra.userPreferences.v1';
const PLAYBACK = 'astra.playbackPrefs.v1';
const CAPABILITIES = 'astra.serverCapabilities.v1';
const PROFILES = 'astra.serverProfiles.v1';

const storage = AsyncStorage as unknown as {
  getItem: jest.Mock;
  setItem: jest.Mock;
  clear: () => Promise<void>;
};
const backListeners: Array<() => boolean> = [];

type Screen = ReturnType<typeof render>;
const props = (screen: Screen) => settingsProps(screen);
const records = (screen: Screen) => settingsRecords(props(screen).model ?? '');
const title = (screen: Screen) => records(screen)[0][1];
const statusLine = (screen: Screen) =>
  records(screen).find((r) => r[0] === 'side' && r[1] === 'status');
const writesTo = (key: string) =>
  storage.setItem.mock.calls.filter(([k]) => k === key);
const stored = async (key: string) =>
  JSON.parse((await storage.getItem(key)) as string);

const onPage = async (screen: Screen, page: string) => {
  await waitFor(() => expect(props(screen).page).toBe(page));
};
const press = (screen: Screen, key: string) => dispatchTV(screen, key);
const back = async () => {
  await act(async () => {
    backListeners.at(-1)?.();
  });
};

const renderFlow = (
  flow: OnboardingFlow,
  extra: Partial<React.ComponentProps<typeof OnboardingScreen>> = {},
) => {
  const handlers = {
    onConnected: jest.fn(),
    onFinished: jest.fn(),
    onLocale: jest.fn(),
    onExit: jest.fn(),
  };
  const screen = render(
    <OnboardingScreen flow={flow} {...handlers} {...extra} />,
  );
  return {screen, ...handlers};
};

/** Types into the hidden system-keyboard field, then closes the keyboard. */
const type = async (screen: Screen, field: string, text: string) => {
  const input = await waitFor(() =>
    screen.getByTestId(`onboarding-input-${field}`),
  );
  fireEvent.changeText(input, text);
  fireEvent(input, 'blur');
  await waitFor(() =>
    expect(screen.queryByTestId(`onboarding-input-${field}`)).toBeNull(),
  );
};

beforeEach(async () => {
  jest.useRealTimers();
  await storage.clear();
  jest.clearAllMocks();
  backListeners.length = 0;
  (useKeplerBackHandler as jest.Mock).mockImplementation(() => ({
    addEventListener: (_: string, listener: () => boolean) => {
      backListeners.push(listener);
      return {remove: jest.fn()};
    },
    exitApp: jest.fn(),
  }));
  jest.mocked(discoverServers).mockResolvedValue([SERVER]);
  jest.mocked(connect).mockResolvedValue(INFO);
  jest.mocked(isQuickConnectEnabled).mockResolvedValue(true);
  jest.mocked(authenticate).mockResolvedValue({
    accessToken: 'token-1',
    userId: 'user-1',
    username: 'viewer',
  } as never);
  jest.mocked(getLibraries).mockResolvedValue([
    {id: 'movies', name: 'Movies', type: 'movies'},
    {id: 'music', name: 'Music', type: 'music'},
  ]);
});

describe('OnboardingScreen', () => {
  it('runs a fresh install end to end and writes every store once', async () => {
    const {screen, onConnected, onFinished, onLocale} = renderFlow('fresh');
    await onPage(screen, 'welcome');
    await press(screen, 'select');
    await onPage(screen, 'language');

    // Language: moving switches the UI live; Select confirms and moves on.
    await press(screen, 'down');
    expect(onLocale).toHaveBeenLastCalledWith('de');
    await press(screen, 'up');
    expect(onLocale).toHaveBeenLastCalledWith('en');
    await press(screen, 'select');
    await onPage(screen, 'tailscale');
    expect(props(screen).direction).toBe(1);

    // No is focused by default.
    expect(props(screen).focus).toBe(1);
    await press(screen, 'select');
    await onPage(screen, 'server');
    await waitFor(() => expect(records(screen)[1][1]).toBe('Den Server'));
    expect(discoverServers).toHaveBeenCalledWith(
      expect.objectContaining({subnetPrefixes: ['192.168.1']}),
    );

    await press(screen, 'select');
    await onPage(screen, 'signInMethod');
    expect(connect).toHaveBeenCalledWith(SERVER.address);
    expect(title(screen)).toContain('Den Server');

    await press(screen, 'down');
    await press(screen, 'select');
    await onPage(screen, 'password');
    await press(screen, 'select');
    await type(screen, 'username', 'viewer');
    await press(screen, 'down');
    await press(screen, 'select');
    await type(screen, 'password', 'secret');
    expect(records(screen)[2][2]).toBe('••••••');
    await press(screen, 'down');
    await press(screen, 'select');

    await onPage(screen, 'videoCard');
    expect(authenticate).toHaveBeenCalledWith(INFO.baseUrl, 'viewer', 'secret');
    expect(onConnected).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'server-1:user-1',
        serverUrl: INFO.baseUrl,
        accessToken: 'token-1',
      }),
    );
    expect(writesTo(PROFILES)).toHaveLength(1);

    // Defaults through the questions.
    for (const page of [
      'sound',
      'subtitles',
      'subtitleLook',
      'audioLanguage',
      'accent',
      'watching',
      'libraries',
    ]) {
      await press(screen, 'select');
      await onPage(screen, page);
    }

    // Libraries: all on; hide Movies, then Done.
    await waitFor(() => expect(records(screen)[1][1]).toBe('Movies'));
    expect(getLibraries).toHaveBeenCalledWith(
      INFO.baseUrl,
      'token-1',
      'user-1',
    );
    await press(screen, 'select');
    await waitFor(() => expect(records(screen)[1][4]).toBe('0'));
    await press(screen, 'down');
    await press(screen, 'down');
    expect(storage.setItem).not.toHaveBeenCalledWith(
      USER_PREFS,
      expect.anything(),
    );
    await press(screen, 'select');
    await onPage(screen, 'done');
    await waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1), {
      timeout: 4000,
    });

    for (const key of [USER_PREFS, PLAYBACK, CAPABILITIES, ONBOARDING_KEY]) {
      expect(writesTo(key)).toHaveLength(1);
    }
    expect(writesTo(PROFILES)).toHaveLength(1);
    const caps = (await stored(CAPABILITIES)).servers[KEY];
    expect(caps).toMatchObject({
      videoTranscode: 'cpu',
      videoTranscodeSource: 'stated',
      maxAudioChannels: 6,
      maxAudioChannelsSource: 'stated',
      serverSetupDone: true,
      interviewCompleted: true,
    });
    const prefs = await stored(USER_PREFS);
    expect(prefs.homeRowHiddenLibraries).toEqual({[KEY]: ['movies']});
    expect(prefs.accentColor).toBe('astra_violet');
    expect(await storage.getItem(ONBOARDING_KEY)).toBe('done');
  }, 20000);

  it('returns to the sign-in choice when Quick Connect expires, keeping the server', async () => {
    jest.useFakeTimers();
    jest
      .mocked(initiateQuickConnect)
      .mockResolvedValue({code: '482913', secret: 'secret-1'});
    jest.mocked(pollQuickConnect).mockRejectedValue(new Error('gone'));
    const {screen} = renderFlow('pickServer');
    await onPage(screen, 'server');
    await waitFor(() => expect(records(screen)[1][1]).toBe('Den Server'));
    await press(screen, 'select');
    await onPage(screen, 'signInMethod');
    await press(screen, 'select');
    await onPage(screen, 'quickConnect');
    await waitFor(() =>
      expect(
        records(screen).find((r) => r[0] === 'side' && r[1] === 'code')?.[2],
      ).toBe('482913'),
    );
    expect(statusLine(screen)?.[3]).toBe('busy');

    for (let i = 0; i < 3; i++) {
      await act(async () => {
        await jest.advanceTimersByTimeAsync(3000);
      });
    }
    await onPage(screen, 'signInMethod');
    expect(pollQuickConnect).toHaveBeenCalledTimes(3);
    expect(statusLine(screen)?.slice(2)).toEqual([
      'Quick Connect expired or lost contact with the server.',
      'error',
    ]);
    expect(title(screen)).toContain('Den Server');
    expect(authenticateWithQuickConnect).not.toHaveBeenCalled();

    // Polling stopped with the page.
    await act(async () => {
      await jest.advanceTimersByTimeAsync(9000);
    });
    expect(pollQuickConnect).toHaveBeenCalledTimes(3);
  });

  it('shows an unreachable server on the address page', async () => {
    jest.mocked(discoverServers).mockResolvedValue([]);
    jest.mocked(connect).mockRejectedValue('offline');
    const {screen} = renderFlow('pickServer');
    await onPage(screen, 'server');
    await waitFor(() => expect(statusLine(screen)?.[3]).toBe('info'));
    await press(screen, 'select');
    await onPage(screen, 'address');
    await press(screen, 'select');
    await type(screen, 'address', 'http://10.0.0.9:8096');
    expect(records(screen)[1][2]).toBe('http://10.0.0.9:8096');
    await press(screen, 'down');
    await press(screen, 'select');
    await waitFor(() =>
      expect(statusLine(screen)?.slice(2)).toEqual([
        'Unable to reach the server.',
        'error',
      ]),
    );
    expect(connect).toHaveBeenCalledWith('http://10.0.0.9:8096');
    expect(props(screen).page).toBe('address');
  });

  it('walks an upgrader through the questions only and keeps a measured answer', async () => {
    await storage.setItem(
      CAPABILITIES,
      JSON.stringify({
        version: 1,
        servers: {
          [KEY]: {videoTranscode: 'unable', videoTranscodeSource: 'detected'},
        },
      }),
    );
    await storage.setItem(
      USER_PREFS,
      JSON.stringify({
        appearanceMigrated: true,
        subtitleMode: 'alwaysOff',
        homeRows: [
          {id: 'latestMusic', visible: true},
          {id: 'continue', visible: true},
        ],
        homeRowHiddenLibraries: {[KEY]: ['music']},
      }),
    );
    storage.setItem.mockClear();
    const {screen, onConnected, onFinished} = renderFlow('questions', {
      profile: PROFILE,
    });
    const seen: string[] = [];
    await onPage(screen, 'videoCard');
    expect(props(screen).focus).toBe(1);
    expect(statusLine(screen)?.slice(2)).toEqual([
      'Astra found that Den Server can’t convert video.',
      'info',
    ]);
    while (props(screen).page !== 'libraries') {
      seen.push(props(screen).page);
      const before = props(screen).page;
      await press(screen, 'select');
      await waitFor(() => expect(props(screen).page).not.toBe(before));
    }
    // Their current visibility: Music hidden.
    await waitFor(() => expect(records(screen)[2][1]).toBe('Music'));
    expect(records(screen)[2][4]).toBe('0');
    await press(screen, 'down');
    await press(screen, 'down');
    await press(screen, 'select');
    await waitFor(() => expect(onFinished).toHaveBeenCalled(), {
      timeout: 4000,
    });

    for (const page of [
      'welcome',
      'language',
      'tailscale',
      'tailscaleSignIn',
      'server',
      'address',
      'signInMethod',
      'quickConnect',
      'password',
      // Subtitles are always off, so their look is skipped.
      'subtitleLook',
    ]) {
      expect(seen).not.toContain(page);
    }
    expect(onConnected).not.toHaveBeenCalled();
    expect(writesTo(PROFILES)).toHaveLength(0);
    const caps = (await stored(CAPABILITIES)).servers[KEY];
    expect(caps).toMatchObject({
      videoTranscode: 'unable',
      videoTranscodeSource: 'detected',
      serverSetupDone: true,
      interviewCompleted: true,
    });
    const prefs = await stored(USER_PREFS);
    expect(prefs.homeRows.map((r: {id: string}) => r.id)).toEqual([
      'continue',
      'latestMusic',
    ]);
    expect(prefs.homeRowHiddenLibraries).toEqual({[KEY]: ['music']});
    expect(await storage.getItem(ONBOARDING_KEY)).toBe('done');
  }, 15000);

  it('writes a stated answer when a measured one is changed', async () => {
    await storage.setItem(
      CAPABILITIES,
      JSON.stringify({
        version: 1,
        servers: {
          [KEY]: {videoTranscode: 'unable', videoTranscodeSource: 'detected'},
        },
      }),
    );
    const {screen, onFinished} = renderFlow('serverQuestions', {
      profile: PROFILE,
    });
    await onPage(screen, 'videoCard');
    await press(screen, 'up');
    await press(screen, 'select');
    await onPage(screen, 'sound');
    await press(screen, 'select');
    await onPage(screen, 'libraries');
    await waitFor(() => expect(records(screen)[1][1]).toBe('Movies'));
    await press(screen, 'down');
    await press(screen, 'down');
    await press(screen, 'select');
    await waitFor(() => expect(onFinished).toHaveBeenCalled(), {
      timeout: 4000,
    });
    const caps = (await stored(CAPABILITIES)).servers[KEY];
    expect(caps).toMatchObject({
      videoTranscode: 'hardware',
      videoTranscodeSource: 'stated',
      serverSetupDone: true,
    });
  }, 10000);

  it('leaves the onboarding marker alone for server questions', async () => {
    const {screen, onFinished} = renderFlow('serverQuestions', {
      profile: PROFILE,
    });
    await onPage(screen, 'videoCard');
    await press(screen, 'select');
    await onPage(screen, 'sound');
    await press(screen, 'select');
    await onPage(screen, 'libraries');
    await waitFor(() => expect(records(screen)[1][1]).toBe('Movies'));
    await press(screen, 'down');
    await press(screen, 'down');
    await press(screen, 'select');
    await waitFor(() => expect(onFinished).toHaveBeenCalled(), {
      timeout: 4000,
    });
    expect(writesTo(ONBOARDING_KEY)).toHaveLength(0);
    expect(await storage.getItem(ONBOARDING_KEY)).toBeNull();
    expect((await stored(CAPABILITIES)).servers[KEY].serverSetupDone).toBe(
      true,
    );
  }, 10000);

  it('lists LAN and tailnet servers together, labelled by how they were found', async () => {
    jest.mocked(tailnetAvailable).mockReturnValue(true);
    jest.mocked(tailnetStatus).mockReturnValue({state: 2} as never);
    jest.mocked(findTailnetServers).mockResolvedValue([
      {
        id: 'server-2',
        name: 'Cabin\tServer',
        address: 'http://100.64.0.5:8096',
        via: 'tailnet',
      },
      {...SERVER, via: 'tailnet'},
    ]);
    const {screen} = renderFlow('pickServer');
    await onPage(screen, 'server');
    await waitFor(() =>
      expect(
        records(screen)
          .filter((r) => r[0] === 'choice')
          .map((r) => [r[1], r[3]]),
      ).toEqual([
        ['Den Server', 'Network'],
        ['Cabin Server', 'Tailscale'],
        ['Type an address', ''],
        ['Scan again', ''],
      ]),
    );
  });

  it('asks to exit on Back from the first page', async () => {
    const {screen, onExit} = renderFlow('pickServer');
    await onPage(screen, 'server');
    await back();
    expect(onExit).toHaveBeenCalledTimes(1);
  });
});
