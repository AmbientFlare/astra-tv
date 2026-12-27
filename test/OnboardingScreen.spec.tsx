import React from 'react';
import {act, fireEvent, render, waitFor} from '@testing-library/react-native';
import {
  AsyncStorage,
  useKeplerBackHandler,
} from '@amazon-devices/react-native-kepler';
import {OnboardingScreen} from '../src/screens/Onboarding';
import {initialState} from '../src/screens/Onboarding/flow';
import type {OnboardingFlow} from '../src/screens/Onboarding/flow';
import {finishOnboarding} from '../src/screens/Onboarding/effects';
import {
  defaultPlaybackPrefs,
  defaultUserPreferences,
} from '../src/services/storage';
import {defaultServerCapabilities} from '../src/services/serverCapabilities/defaults';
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
import {getTraces, resetTraces} from '../src/services/logging/trace';
import {
  connectTailnet,
  findTailnetServers,
  tailnetAvailable,
  tailnetNeedsSignIn,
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

const onPage = async (screen: Screen, page: string, timeout = 1000) => {
  await waitFor(() => expect(props(screen).page).toBe(page), {timeout});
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
    <OnboardingScreen
      flow={flow}
      {...handlers}
      {...extra}
      // Picking a server asks the server's questions only once onboarding is done.
      onboardingDone={extra.onboardingDone ?? true}
    />,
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
  // Earlier tests may have joined the tailnet.
  jest.mocked(tailnetAvailable).mockReturnValue(false);
  jest.mocked(tailnetStatus).mockReturnValue(null);
  jest.mocked(tailnetNeedsSignIn).mockReturnValue(false);
  jest.mocked(findTailnetServers).mockResolvedValue([]);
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
    await onPage(screen, 'language');

    // Language: moving switches the UI live; Select confirms and moves on.
    // Focus moves are not stored: leaving mid-page keeps the stored one.
    await press(screen, 'down');
    expect(onLocale).toHaveBeenLastCalledWith('de', false);
    await press(screen, 'up');
    expect(onLocale).toHaveBeenLastCalledWith('en', false);
    await press(screen, 'select');
    expect(onLocale).toHaveBeenLastCalledWith('en', true);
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
    // Surround was confirmed as shown on a server on defaults: it keeps
    // following the playback setting rather than becoming a stated answer.
    expect(caps).toMatchObject({
      videoTranscode: 'cpu',
      videoTranscodeSource: 'stated',
      maxAudioChannels: 6,
      maxAudioChannelsSource: 'default',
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
    resetTraces();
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
    // A crash report can say which step setup stopped at, without an address.
    const crumbs = getTraces().filter(({label}) => label.startsWith('setup.'));
    expect(crumbs.map(({label, detail}) => [label, detail])).toEqual([
      ['setup.page', 'server'],
      ['setup.page', 'address'],
      ['setup.connectFailed', 'other'],
    ]);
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
    // The upgrader's own Home order is kept: no starting order over it.
    expect(prefs.homeRows.map((r: {id: string}) => r.id)).toEqual([
      'latestMusic',
      'continue',
      'nextUp',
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

  it('keeps focus on the selected tailnet server when LAN results arrive', async () => {
    let finishLan!: (servers: (typeof SERVER)[]) => void;
    jest.mocked(discoverServers).mockReturnValueOnce(
      new Promise((resolve) => {
        finishLan = resolve;
      }),
    );
    jest.mocked(tailnetAvailable).mockReturnValue(true);
    jest.mocked(tailnetStatus).mockReturnValue({state: 2} as never);
    jest
      .mocked(findTailnetServers)
      .mockResolvedValueOnce([
        {...SERVER, id: 'other', name: 'Cabin', via: 'tailnet'},
      ]);
    const {screen} = renderFlow('pickServer');
    await waitFor(() => expect(records(screen)[1][1]).toBe('Cabin'));
    await act(async () => finishLan([SERVER]));
    await waitFor(() => expect(props(screen).focus).toBe(1));
    expect(records(screen)[2][1]).toBe('Cabin');
  });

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

  const SAVED = {...PROFILE, lastUsed: 5};
  const choices = (screen: Screen) =>
    records(screen).filter((r) => r[0] === 'choice');

  it('lists saved profiles first and reuses a saved sign-in', async () => {
    const other = {
      ...PROFILE,
      id: 'server-9:user-2',
      name: 'Old Box',
      serverUrl: 'http://192.168.1.99:8096',
      username: 'kid',
      lastUsed: 2,
    };
    const {screen, onConnected} = renderFlow('pickServer', {
      savedProfiles: [other, SAVED],
    });
    await onPage(screen, 'server');
    await waitFor(() => expect(discoverServers).toHaveBeenCalled());
    // The found Den Server is the saved one, so it is not listed twice.
    await waitFor(() =>
      expect(choices(screen).map((r) => [r[1], r[2], r[3]])).toEqual([
        ['Den Server · viewer', PROFILE.serverUrl, 'Saved'],
        ['Old Box · kid', 'http://192.168.1.99:8096', 'Saved'],
        ['Type an address', expect.any(String), ''],
        ['Scan again', '', ''],
      ]),
    );
    expect(props(screen).focus).toBe(0);
    await press(screen, 'select');
    await onPage(screen, 'videoCard');
    expect(connect).not.toHaveBeenCalled();
    expect(authenticate).not.toHaveBeenCalled();
    expect(onConnected).toHaveBeenCalledWith(
      expect.objectContaining({id: PROFILE.id, accessToken: 'token-1'}),
    );
    expect(onConnected.mock.calls[0][0].lastUsed).toBeGreaterThan(5);
    expect(writesTo(PROFILES)).toHaveLength(1);
    await back();
    await onPage(screen, 'server');
  });

  it('signs a signed-out saved profile in again on its server', async () => {
    const {screen} = renderFlow('pickServer', {
      savedProfiles: [{...SAVED, accessToken: ''}],
    });
    await onPage(screen, 'server');
    await press(screen, 'select');
    await onPage(screen, 'signInMethod');
    expect(connect).toHaveBeenCalledWith(PROFILE.serverUrl);
    await press(screen, 'down');
    await press(screen, 'select');
    await onPage(screen, 'password');
    expect(records(screen)[1][2]).toBe('viewer');
  });

  it('never sets the onboarding marker after picking a server', async () => {
    await storage.setItem(
      CAPABILITIES,
      JSON.stringify({version: 1, servers: {[KEY]: {serverSetupDone: true}}}),
    );
    const {screen, onFinished} = renderFlow('pickServer', {
      savedProfiles: [SAVED],
    });
    await onPage(screen, 'server');
    await press(screen, 'select');
    await waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1));
    expect(writesTo(ONBOARDING_KEY)).toHaveLength(0);
  });

  it('asks an upgrader without automatic sign-in each question once, after picking a server', async () => {
    await storage.setItem(
      USER_PREFS,
      JSON.stringify({appearanceMigrated: true}),
    );
    const pick = renderFlow('pickServer', {
      savedProfiles: [SAVED],
      onboardingDone: false,
    });
    await onPage(pick.screen, 'server');
    await press(pick.screen, 'select');
    // Picking the server ends at sign-in: no server pages, no "all set".
    await waitFor(() => expect(pick.onFinished).toHaveBeenCalledTimes(1));
    expect(props(pick.screen).page).toBe('server');
    expect(pick.onConnected).toHaveBeenCalledTimes(1);
    pick.screen.unmount();

    // Home then asks everything once, with one closing page.
    const signed = pick.onConnected.mock.calls[0][0];
    const q = renderFlow('questions', {profile: signed});
    const seen: string[] = [];
    await onPage(q.screen, 'videoCard');
    while (props(q.screen).page !== 'libraries') {
      seen.push(props(q.screen).page);
      const before = props(q.screen).page;
      await press(q.screen, 'select');
      await waitFor(() => expect(props(q.screen).page).not.toBe(before));
    }
    await waitFor(() => expect(records(q.screen)[2][1]).toBe('Music'));
    await press(q.screen, 'down');
    await press(q.screen, 'down');
    await press(q.screen, 'select');
    await onPage(q.screen, 'done');
    await waitFor(() => expect(q.onFinished).toHaveBeenCalledTimes(1), {
      timeout: 4000,
    });
    expect(seen.slice(0, 2)).toEqual(['videoCard', 'sound']);
    expect((await stored(CAPABILITIES)).servers[KEY].serverSetupDone).toBe(
      true,
    );
    expect(await storage.getItem(ONBOARDING_KEY)).toBe('done');
  }, 15000);

  it('keeps a server’s hidden libraries when Done comes before they load', async () => {
    await storage.setItem(
      USER_PREFS,
      JSON.stringify({
        appearanceMigrated: true,
        homeRowHiddenLibraries: {[KEY]: ['music']},
      }),
    );
    jest.mocked(getLibraries).mockReturnValue(new Promise(() => undefined));
    const {screen, onFinished} = renderFlow('pickServer', {
      savedProfiles: [SAVED],
    });
    await onPage(screen, 'server');
    await press(screen, 'select');
    await onPage(screen, 'videoCard');
    await press(screen, 'select');
    await onPage(screen, 'sound');
    await press(screen, 'select');
    await onPage(screen, 'libraries');
    // Nothing listed yet: Done is the only entry.
    await press(screen, 'select');
    await waitFor(() => expect(onFinished).toHaveBeenCalled(), {
      timeout: 4000,
    });
    expect((await stored(USER_PREFS)).homeRowHiddenLibraries).toEqual({
      [KEY]: ['music'],
    });
    expect((await stored(CAPABILITIES)).servers[KEY].serverSetupDone).toBe(
      true,
    );
  }, 10000);

  it('keeps the http:// caution on the address and sign-in pages', async () => {
    const caution =
      'Playback from an unencrypted (http://) server may not be supported on this device. If your server also has an https:// address, try adding it that way.';
    jest.mocked(discoverServers).mockResolvedValue([]);
    jest
      .mocked(initiateQuickConnect)
      .mockResolvedValue({code: '111222', secret: 'secret-2'});
    jest.mocked(pollQuickConnect).mockResolvedValue(false);
    const {screen} = renderFlow('pickServer');
    await onPage(screen, 'server');
    await press(screen, 'select');
    await onPage(screen, 'address');
    await press(screen, 'select');
    await type(screen, 'address', 'http://192.168.1.20:8096');
    expect(statusLine(screen)?.slice(2)).toEqual([caution, 'info']);
    await press(screen, 'down');
    await press(screen, 'select');
    await onPage(screen, 'signInMethod');
    expect(statusLine(screen)?.slice(2)).toEqual([caution, 'info']);
    await press(screen, 'select');
    await onPage(screen, 'quickConnect');
    await waitFor(() =>
      expect(
        records(screen).some(
          (r) => r[0] === 'side' && r[1] === 'text' && r[2] === caution,
        ),
      ).toBe(true),
    );
    await back();
    await onPage(screen, 'signInMethod');
    await press(screen, 'down');
    await press(screen, 'select');
    await onPage(screen, 'password');
    expect(statusLine(screen)?.slice(2)).toEqual([caution, 'info']);
  });

  it.each([8, 2])(
    'keeps an upgrader’s own sound setting (%i channels) when the server is on defaults',
    async (channels) => {
      await storage.setItem(
        PLAYBACK,
        JSON.stringify({version: 1, maxAudioChannels: channels}),
      );
      await storage.setItem(
        USER_PREFS,
        JSON.stringify({appearanceMigrated: true}),
      );
      storage.setItem.mockClear();
      const {screen, onFinished} = renderFlow('serverQuestions', {
        profile: PROFILE,
      });
      await onPage(screen, 'videoCard');
      await press(screen, 'select');
      await onPage(screen, 'sound');
      // 7.1 shows as surround; stereo as stereo.
      expect(props(screen).focus).toBe(channels === 2 ? 0 : 1);
      await press(screen, 'select');
      await onPage(screen, 'libraries');
      await waitFor(() => expect(records(screen)[1][1]).toBe('Movies'));
      await press(screen, 'down');
      await press(screen, 'down');
      await press(screen, 'select');
      await waitFor(() => expect(onFinished).toHaveBeenCalled(), {
        timeout: 4000,
      });
      expect(writesTo(PLAYBACK)).toHaveLength(0);
      expect((await stored(PLAYBACK)).maxAudioChannels).toBe(channels);
      const caps = (await stored(CAPABILITIES)).servers[KEY];
      expect(caps.maxAudioChannelsSource ?? 'default').toBe('default');
      expect(caps.serverSetupDone).toBe(true);
    },
    10000,
  );

  it('signs in to Tailscale from the address page, then connects', async () => {
    const url = 'http://100.64.0.5:8096';
    jest.mocked(discoverServers).mockResolvedValue([]);
    jest.mocked(tailnetAvailable).mockReturnValue(true);
    jest.mocked(tailnetNeedsSignIn).mockReturnValue(true);
    jest.mocked(tailnetStatus).mockReturnValue({
      state: 3,
      authUrl: 'https://login.example/a/123',
    } as never);
    const {screen} = renderFlow('pickServer');
    await onPage(screen, 'server');
    await press(screen, 'select');
    await onPage(screen, 'address');
    await press(screen, 'select');
    await type(screen, 'address', url);
    await press(screen, 'down');
    await press(screen, 'select');
    await onPage(screen, 'tailscaleSignIn');
    expect(connectTailnet).toHaveBeenCalled();
    await waitFor(() =>
      expect(
        records(screen).find((r) => r[0] === 'side' && r[1] === 'qr')?.[2],
      ).toBe('https://login.example/a/123'),
    );
    expect(connect).not.toHaveBeenCalled();

    // The TV joins: the address is connected without asking again.
    jest.mocked(tailnetNeedsSignIn).mockReturnValue(false);
    jest
      .mocked(tailnetStatus)
      .mockReturnValue({state: 2, ip: '100.64.0.9'} as never);
    await onPage(screen, 'signInMethod', 3000);
    expect(connect).toHaveBeenCalledWith(url);
    await back();
    await onPage(screen, 'address');
  }, 10000);

  it('does not save a Quick Connect sign-in that lands after Back', async () => {
    jest.useFakeTimers();
    let approve: (value: unknown) => void = () => undefined;
    jest
      .mocked(initiateQuickConnect)
      .mockResolvedValue({code: '777888', secret: 'secret-3'});
    jest.mocked(pollQuickConnect).mockResolvedValue(true);
    jest.mocked(authenticateWithQuickConnect).mockReturnValue(
      new Promise((resolve) => {
        approve = resolve;
      }) as never,
    );
    const {screen, onConnected} = renderFlow('pickServer');
    await onPage(screen, 'server');
    await waitFor(() => expect(records(screen)[1][1]).toBe('Den Server'));
    await press(screen, 'select');
    await onPage(screen, 'signInMethod');
    await press(screen, 'select');
    await onPage(screen, 'quickConnect');
    await act(async () => {
      await jest.advanceTimersByTimeAsync(3000);
    });
    expect(authenticateWithQuickConnect).toHaveBeenCalled();
    await back();
    await onPage(screen, 'signInMethod');
    await act(async () => {
      approve({accessToken: 'token-q', userId: 'user-1', username: 'viewer'});
      await jest.advanceTimersByTimeAsync(0);
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(onConnected).not.toHaveBeenCalled();
    expect(writesTo(PROFILES)).toHaveLength(0);
    expect(props(screen).page).toBe('signInMethod');
  });

  it('clears a typed password when leaving the password page', async () => {
    const {screen} = renderFlow('pickServer');
    await onPage(screen, 'server');
    await press(screen, 'select');
    await onPage(screen, 'signInMethod');
    await press(screen, 'down');
    await press(screen, 'select');
    await onPage(screen, 'password');
    await press(screen, 'down');
    await press(screen, 'select');
    await type(screen, 'password', 'sample');
    await back();
    await onPage(screen, 'signInMethod');
    await press(screen, 'down');
    await press(screen, 'select');
    await onPage(screen, 'password');
    expect(records(screen).filter((r) => r[0] === 'field')[1][2]).toBe('');
  });

  it('does not persist a password sign-in that resolves after unmount', async () => {
    let authenticateUser: (value: unknown) => void = () => undefined;
    jest.mocked(authenticate).mockReturnValue(
      new Promise((resolve) => {
        authenticateUser = resolve;
      }) as never,
    );
    const {screen, onConnected} = renderFlow('pickServer');
    await onPage(screen, 'server');
    await press(screen, 'select');
    await onPage(screen, 'signInMethod');
    await press(screen, 'down');
    await press(screen, 'select');
    await onPage(screen, 'password');
    await press(screen, 'down');
    await press(screen, 'down');
    await press(screen, 'select');
    expect(authenticate).toHaveBeenCalled();

    screen.unmount();
    await act(async () => {
      authenticateUser({
        accessToken: 'late-token',
        userId: 'user-1',
        username: 'viewer',
      });
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(onConnected).not.toHaveBeenCalled();
    expect(writesTo(PROFILES)).toHaveLength(0);
  });

  it('goes back past a finished sign-in from the first question', async () => {
    jest.useFakeTimers();
    jest
      .mocked(initiateQuickConnect)
      .mockResolvedValue({code: '123456', secret: 'secret-4'});
    jest.mocked(pollQuickConnect).mockResolvedValue(true);
    jest.mocked(authenticateWithQuickConnect).mockResolvedValue({
      accessToken: 'token-q',
      userId: 'user-1',
      username: 'viewer',
    } as never);
    const {screen} = renderFlow('pickServer');
    await onPage(screen, 'server');
    await waitFor(() => expect(records(screen)[1][1]).toBe('Den Server'));
    await press(screen, 'select');
    await onPage(screen, 'signInMethod');
    await press(screen, 'select');
    await onPage(screen, 'quickConnect');
    await act(async () => {
      await jest.advanceTimersByTimeAsync(3000);
    });
    await onPage(screen, 'videoCard');
    expect(props(screen).direction).toBe(1);
    await back();
    // The sign-in choice, not the finished Quick Connect page with a new code.
    await onPage(screen, 'signInMethod');
    expect(props(screen).direction).toBe(-1);
    expect(initiateQuickConnect).toHaveBeenCalledTimes(1);
    await back();
    await onPage(screen, 'server');
  });

  it('asks to exit on Back from the first page', async () => {
    const {screen, onExit} = renderFlow('pickServer');
    await onPage(screen, 'server');
    await back();
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it('takes no keys and leaves Back to the app while paused', async () => {
    const {screen, onExit} = renderFlow('pickServer', {paused: true});
    await onPage(screen, 'server');
    const focus = props(screen).focus;
    await press(screen, 'down');
    expect(props(screen).focus).toBe(focus);
    expect(backListeners.at(-1)?.()).toBe(false);
    expect(onExit).not.toHaveBeenCalled();

    screen.rerender(
      <OnboardingScreen
        flow="pickServer"
        onboardingDone
        onConnected={jest.fn()}
        onFinished={jest.fn()}
        onLocale={jest.fn()}
        onExit={onExit}
      />,
    );
    await back();
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it('opens the TV keyboard for typed fields', async () => {
    jest.mocked(discoverServers).mockResolvedValue([]);
    const {screen} = renderFlow('pickServer');
    await onPage(screen, 'server');
    await press(screen, 'select');
    await onPage(screen, 'address');
    await press(screen, 'select');
    const input = await waitFor(() =>
      screen.getByTestId('onboarding-input-address'),
    );
    expect(input.props).toMatchObject({showSoftInputOnFocus: true});
  });

  it('says so when the libraries cannot be loaded, and still finishes', async () => {
    jest.mocked(getLibraries).mockRejectedValue(new Error('offline'));
    const {screen, onFinished} = renderFlow('serverQuestions', {
      profile: PROFILE,
    });
    await onPage(screen, 'videoCard');
    await press(screen, 'select');
    await onPage(screen, 'sound');
    await press(screen, 'select');
    await onPage(screen, 'libraries');
    await waitFor(() =>
      expect(statusLine(screen)?.slice(2)).toEqual([
        'Unable to load libraries.',
        'error',
      ]),
    );
    await press(screen, 'select');
    await waitFor(() => expect(onFinished).toHaveBeenCalled(), {
      timeout: 4000,
    });
  }, 10000);

  it('retains answers and retries a failed save before reporting completion', async () => {
    const setItem = storage.setItem.getMockImplementation()!;
    storage.setItem.mockImplementation(async (key: string, value: string) => {
      if (key === CAPABILITIES) throw new Error('storage gone');
      return setItem(key, value);
    });
    try {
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
      await waitFor(() =>
        expect(statusLine(screen)?.slice(2)).toEqual([
          'Could not save. Try again.',
          'error',
        ]),
      );
      expect(onFinished).not.toHaveBeenCalled();
      expect(props(screen).page).toBe('libraries');
      storage.setItem.mockImplementation(setItem);
      await press(screen, 'select');
      await waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1), {
        timeout: 4000,
      });
      expect((await stored(CAPABILITIES)).servers[KEY].serverSetupDone).toBe(
        true,
      );
    } finally {
      storage.setItem.mockImplementation(setItem);
    }
  }, 10000);
});

describe('finishOnboarding', () => {
  const freshState = () => ({
    ...initialState('fresh', {
      prefs: defaultUserPreferences,
      playback: defaultPlaybackPrefs,
      capabilities: defaultServerCapabilities,
      systemLocale: 'en',
      hiddenLibraries: [],
      onboardingDone: false,
    }),
    libraries: [{id: 'music', name: 'Music', type: 'music'}],
  });
  const finish = () =>
    finishOnboarding({
      state: freshState(),
      serverUrl: INFO.baseUrl,
      capabilities: defaultServerCapabilities,
      playbackBefore: defaultPlaybackPrefs,
      serverAnswered: true,
      librariesLoaded: true,
    });

  beforeEach(async () => {
    await storage.clear();
  });

  it('keeps a Home order someone already set, even on a fresh run', async () => {
    await storage.setItem(
      USER_PREFS,
      JSON.stringify({
        appearanceMigrated: true,
        homeRows: [
          {id: 'latestMusic', visible: true},
          {id: 'continue', visible: true},
        ],
      }),
    );
    await finish();
    expect(
      (await stored(USER_PREFS)).homeRows.map((r: {id: string}) => r.id),
    ).toEqual(['latestMusic', 'continue', 'nextUp']);
  });

  it('sets the starting order on a fresh run with Home still on defaults', async () => {
    await finish();
    const rows = (await stored(USER_PREFS)).homeRows.map(
      (r: {id: string}) => r.id,
    );
    expect(rows.at(-1)).toBe('latestMusic');
  });

  it('preserves Home row visibility choices when the order is still default', async () => {
    const rows = defaultUserPreferences.homeRows.map((row) =>
      row.id === 'latestShows' ? {...row, visible: false} : row,
    );
    await storage.setItem(
      USER_PREFS,
      JSON.stringify({appearanceMigrated: true, homeRows: rows}),
    );
    await finish();
    expect((await stored(USER_PREFS)).homeRows).toEqual(rows);
  });
});
