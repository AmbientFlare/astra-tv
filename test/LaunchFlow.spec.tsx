import React from 'react';
import {act, fireEvent, render, waitFor} from '@testing-library/react-native';
import {
  AsyncStorage,
  useHideSplashScreenCallback,
  useKeplerBackHandler,
} from '@amazon-devices/react-native-kepler';
import {RootNavigator} from '../src/navigation';
import {CURRENT_NOTICE_ID} from '../src/components/WhatsNewNotice';
import {getLocale, readStoredLocale, setActiveLocale} from '../src/i18n';
import {ONBOARDING_KEY, markOnboardingDone} from '../src/services/onboarding';
import {
  serverCapabilityKey,
  updateServerCapabilities,
} from '../src/services/serverCapabilities';
import {getLibraries} from '../src/services/jellyfin';
import {getTraces, resetTraces} from '../src/services/logging/trace';
import {routeServerUrl} from '../src/services/tailnet';
import {
  ServerProfile,
  updateUserPreferences,
  upsertServerProfile,
  writeAppState,
} from '../src/services/storage';
import {BOOTSTRAP_CAP_MS, FRESH_SPLASH_MS} from '../src/navigation/splashGate';
import {
  launchLanding,
  questionsAtHome,
  setupFlowFor,
} from '../src/navigation/useLaunchFlow';
import type {ServerCapabilities} from '../src/services/serverCapabilities/types';

jest.mock('@amazon-devices/react-native-kepler', () => ({
  ...jest.requireActual('@amazon-devices/react-native-kepler'),
  useKeplerAppStateManager: () => ({
    addAppStateListener: () => ({remove: () => undefined}),
    getComponentInstance: () => ({}),
  }),
}));

// The onboarding screen has its own tests; here it is a stand-in that shows
// what the navigator hands it, and counts how often it is mounted.
const mockOnboarding: {props: any; mounts: number} = {props: null, mounts: 0};
jest.mock('../src/screens/Onboarding', () => {
  const MockReact = require('react');
  const {Text} = require('react-native');
  return {
    OnboardingScreen: (props: any) => {
      mockOnboarding.props = props;
      MockReact.useEffect(() => {
        mockOnboarding.mounts += 1;
      }, []);
      return MockReact.createElement(
        Text,
        {testID: 'onboarding-screen'},
        props.flow,
      );
    },
  };
});

// Home reports itself ready when the test says so.
const mockHome: {props: any; servers: string[]} = {props: null, servers: []};
jest.mock('../src/screens/HomeScreen', () => {
  const MockReact = require('react');
  const {View} = require('react-native');
  return {
    HomeScreen: (props: any) => {
      mockHome.props = props;
      mockHome.servers.push(props.serverProfile?.id);
      return MockReact.createElement(View, {testID: 'home-screen'});
    },
  };
});

// A startup library reports when its first page is on screen, when told to.
const mockLibrary: {props: any} = {props: null};
jest.mock('../src/screens/LibraryScreen', () => {
  const MockReact = require('react');
  const {View} = require('react-native');
  return {
    LibraryScreen: (props: any) => {
      mockLibrary.props = props;
      return MockReact.createElement(View, {testID: 'library-screen'});
    },
  };
});

jest.mock('../src/screens/SettingsScreen', () => {
  const MockReact = require('react');
  const {Pressable, View} = require('react-native');
  return {
    SettingsScreen: (props: any) =>
      MockReact.createElement(
        View,
        {testID: 'settings-screen'},
        MockReact.createElement(Pressable, {
          testID: 'mock-add-server',
          onPress: props.onAddServer,
        }),
      ),
  };
});

// Tailnet servers all go through the same loopback address while routed.
jest.mock('../src/services/tailnet', () => ({
  ...jest.requireActual('../src/services/tailnet'),
  routeServerUrl: jest.fn((url: string) => url),
}));

jest.mock('../src/screens/PlayerScreen', () => ({PlayerScreen: () => null}));
jest.mock('@amazon-devices/react-native-w3cmedia', () => ({
  AudioPlayer: class {},
  KeplerMediaControlHandler: class {},
  KeplerCaptionsView: () => null,
  KeplerVideoSurfaceView: () => null,
  VideoPlayer: class {},
}));

jest.mock('../src/services/jellyfin', () => ({
  ...jest.requireActual('../src/services/jellyfin'),
  getLibraries: jest.fn(async () => []),
}));
jest.mock('../src/services/jellyfin/liveTv', () => ({
  ...jest.requireActual('../src/services/jellyfin/liveTv'),
  getLiveTvChannels: jest.fn(async () => ({items: [], total: 0})),
}));
jest.mock('../src/services/startup/afterLaunch', () => ({
  afterLaunch: () => () => undefined,
  markLaunchSettled: jest.fn(),
}));
jest.mock('@amazon-devices/keplerscript-netmgr-lib', () => ({
  addEventListener: () => () => undefined,
  configure: jest.fn(),
  refresh: jest.fn(async () => ({isConnected: true})),
}));
jest.mock('../src/i18n', () => ({
  ...jest.requireActual('../src/i18n'),
  readStoredLocale: jest.fn(),
  storeLocale: jest.fn(async () => undefined),
}));

const storage = AsyncStorage as unknown as {
  getItem: jest.Mock;
  clear: () => Promise<void>;
};

// Back goes to the newest handler first and stops at the first that takes
// it, as React Native's back handler does.
let backHandlers: Array<() => boolean | void> = [];
const pressBack = async () => {
  await act(async () => {
    for (const handler of [...backHandlers].reverse()) {
      if (handler()) return;
    }
  });
};
const hideSystemSplash = jest.fn();

const profile = (id: string, lastUsed: number, accessToken = 'token') =>
  ({
    id,
    name: `Server ${id}`,
    serverType: 'jellyfin',
    serverUrl: `http://${id}.example:8096`,
    userId: `user-${id}`,
    accessToken,
    lastUsed,
  } as ServerProfile);

/** Lets real time pass; React applies the updates as the wait ends. */
const pass = (ms: number) =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });

type Screen = ReturnType<typeof render>;
const splash = (screen: Screen) => screen.queryByTestId('launch-splash');
const caption = (screen: Screen) => splash(screen)?.props.caption;

const seed = async ({
  profiles = [] as ServerProfile[],
  onboarded = false,
  serverSetUp = true,
}) => {
  for (const p of profiles) {
    await upsertServerProfile(p);
    if (serverSetUp) {
      await updateServerCapabilities(serverCapabilityKey(p.serverUrl), {
        serverSetupDone: true,
      });
    }
  }
  if (onboarded) {
    await markOnboardingDone();
  }
};

beforeEach(async () => {
  jest.useRealTimers();
  await storage.clear();
  jest.clearAllMocks();
  mockOnboarding.props = null;
  mockOnboarding.mounts = 0;
  mockHome.props = null;
  mockHome.servers = [];
  mockLibrary.props = null;
  jest.mocked(getLibraries).mockResolvedValue([]);
  backHandlers = [];
  setActiveLocale('en');
  jest.mocked(readStoredLocale).mockResolvedValue('en');
  jest.mocked(useHideSplashScreenCallback).mockReturnValue(hideSystemSplash);
  (useKeplerBackHandler as jest.Mock).mockImplementation(() => ({
    addEventListener: (_: string, handler: () => boolean | void) => {
      backHandlers.push(handler);
      return {
        remove: () => {
          backHandlers = backHandlers.filter((h) => h !== handler);
        },
      };
    },
    exitApp: jest.fn(),
  }));
  // The what's-new notice would replace the screen under test.
  await writeAppState({acknowledgedNoticeId: CURRENT_NOTICE_ID});
});

describe('launch', () => {
  it('shows the splash with the first-time caption, then onboarding from the start', async () => {
    jest.mocked(readStoredLocale).mockResolvedValue(null);
    const screen = render(<RootNavigator />);
    // Up from the first frame, without a caption until the flow is known.
    expect(splash(screen)).toBeTruthy();
    expect(caption(screen)).toBe('');
    await waitFor(() =>
      expect(caption(screen)).toBe('Getting Astra ready for the first time'),
    );
    expect(mockOnboarding.props.flow).toBe('fresh');
    expect(splash(screen)?.props.shown).toBe(true);

    // The native picture is up: the system splash goes underneath it.
    act(() => splash(screen)?.props.onShown({nativeEvent: {}}));
    expect(hideSystemSplash).toHaveBeenCalledTimes(1);

    await pass(FRESH_SPLASH_MS - 200);
    expect(splash(screen)?.props.shown).toBe(true);
    await pass(400);
    expect(splash(screen)?.props.shown).toBe(false);
    await pass(600);
    expect(splash(screen)).toBeNull();
    expect(mockOnboarding.mounts).toBe(1);
  });

  it('applies a language at once and keeps the same onboarding on screen', async () => {
    const {storeLocale} = jest.requireMock('../src/i18n');
    const screen = render(<RootNavigator />);
    await waitFor(() => expect(mockOnboarding.props?.flow).toBe('fresh'));

    // Moving focus switches the live UI only; Select stores it.
    act(() => mockOnboarding.props.onLocale('fr', false));
    expect(getLocale()).toBe('fr');
    expect(storeLocale).not.toHaveBeenCalled();
    act(() => mockOnboarding.props.onLocale('de', true));
    expect(getLocale()).toBe('de');
    expect(storeLocale).toHaveBeenCalledTimes(1);
    expect(storeLocale).toHaveBeenCalledWith('de');

    // Signing in carries on through the questions; Home waits for the end.
    const signedIn = profile('new', 5);
    act(() => mockOnboarding.props.onConnected(signedIn));
    expect(screen.queryByTestId('home-screen')).toBeNull();
    expect(screen.getByTestId('onboarding-screen')).toBeTruthy();

    // What the screen wrote before finishing.
    await markOnboardingDone();
    await updateServerCapabilities(serverCapabilityKey(signedIn.serverUrl), {
      serverSetupDone: true,
    });
    await act(async () => mockOnboarding.props.onFinished());
    await waitFor(() => expect(screen.getByTestId('home-screen')).toBeTruthy());
    expect(mockOnboarding.mounts).toBe(1);
    expect(mockHome.props.serverProfile.id).toBe('new');
    expect(getLocale()).toBe('de');
  });

  it('asks an upgrader the questions at Home, never the language', async () => {
    const saved = profile('den', 3);
    await seed({profiles: [saved], serverSetUp: false});
    const screen = render(<RootNavigator />);
    await waitFor(() => expect(mockOnboarding.props?.flow).toBe('questions'));
    expect(mockOnboarding.props.profile.id).toBe('den');
    expect(caption(screen)).toBe('Loading Astra');
    expect(screen.queryByTestId('home-screen')).toBeNull();
    // Onboarding lands somewhere other than Home: the splash goes at once.
    await waitFor(() =>
      expect(splash(screen)?.props.shown ?? false).toBe(false),
    );

    await markOnboardingDone();
    await updateServerCapabilities(serverCapabilityKey(saved.serverUrl), {
      serverSetupDone: true,
    });
    await act(async () => mockOnboarding.props.onFinished());
    await waitFor(() => expect(screen.getByTestId('home-screen')).toBeTruthy());
    expect(mockOnboarding.props.flow).toBe('questions');
  });

  it('asks only the server questions for a server not set up yet', async () => {
    await seed({
      profiles: [profile('den', 3)],
      onboarded: true,
      serverSetUp: false,
    });
    render(<RootNavigator />);
    await waitFor(() =>
      expect(mockOnboarding.props?.flow).toBe('serverQuestions'),
    );
  });

  it('offers Retry when the onboarding marker cannot be read, then recovers', async () => {
    await seed({profiles: [profile('den', 3)], onboarded: true});
    const getItem = storage.getItem.getMockImplementation()!;
    storage.getItem.mockImplementation(async (key: string) => {
      if (key === ONBOARDING_KEY) throw new Error('storage unavailable');
      return getItem(key);
    });
    const screen = render(<RootNavigator />);
    await waitFor(() =>
      expect(screen.getByTestId('navigation-load-failed')).toBeTruthy(),
    );
    // Never guessed "fresh install".
    expect(mockOnboarding.props).toBeNull();
    await waitFor(() =>
      expect(splash(screen)?.props.shown ?? false).toBe(false),
    );

    storage.getItem.mockImplementation(getItem);
    fireEvent.press(screen.getByTestId('navigation-retry'));
    await waitFor(() => expect(screen.getByTestId('home-screen')).toBeTruthy());
    expect(mockOnboarding.props).toBeNull();
  });

  it('opens the server page with saved servers, newest first, when automatic sign-in is off', async () => {
    await seed({
      profiles: [profile('old', 1), profile('new', 9), profile('mid', 5)],
      onboarded: true,
    });
    await updateUserPreferences({autoSignIn: 'disabled'});
    const screen = render(<RootNavigator />);
    await waitFor(() => expect(mockOnboarding.props?.flow).toBe('pickServer'));
    expect(
      mockOnboarding.props.savedProfiles.map((p: ServerProfile) => p.id),
    ).toEqual(['new', 'mid', 'old']);
    expect(caption(screen)).toBe('Loading Astra');

    act(() => mockOnboarding.props.onConnected(profile('mid', 20)));
    expect(screen.queryByTestId('home-screen')).toBeNull();
    await act(async () => mockOnboarding.props.onFinished());
    await waitFor(() => expect(screen.getByTestId('home-screen')).toBeTruthy());
    expect(mockHome.props.serverProfile.id).toBe('mid');
  });

  it('asks the personal questions after a server pick when onboarding never finished', async () => {
    await seed({profiles: [profile('den', 3, '')]});
    const screen = render(<RootNavigator />);
    await waitFor(() => expect(mockOnboarding.props?.flow).toBe('pickServer'));

    act(() => mockOnboarding.props.onConnected(profile('den', 30)));
    await act(async () => mockOnboarding.props.onFinished());
    // Picking a server never sets the marker, so the questions follow at Home.
    await waitFor(() => expect(mockOnboarding.props.flow).toBe('questions'));
    expect(screen.queryByTestId('home-screen')).toBeNull();
    expect(mockOnboarding.mounts).toBe(2);
  });

  it('fades the splash only once Home is ready', async () => {
    await seed({profiles: [profile('den', 3)], onboarded: true});
    const screen = render(<RootNavigator />);
    await waitFor(() => expect(screen.getByTestId('home-screen')).toBeTruthy());
    await waitFor(() => expect(mockHome.props.librariesReady).toBe(true));
    expect(splash(screen)?.props.shown).toBe(true);
    expect(caption(screen)).toBe('Loading Astra');

    act(() => mockHome.props.onReady({heroReady: 'none', rowsReady: true}));
    expect(splash(screen)?.props.shown).toBe(false);
  });

  it.each(['astra.serverProfiles.v1', 'astra.userPreferences.v1'])(
    'preserves unreadable %s and blocks sign-in and fresh setup',
    async (key) => {
      await seed({profiles: [profile('den', 3)], onboarded: true});
      await AsyncStorage.setItem(key, '{broken');
      const screen = render(<RootNavigator />);
      await waitFor(() =>
        expect(screen.getByTestId('navigation-load-failed')).toBeTruthy(),
      );
      expect(screen.queryByTestId('home-screen')).toBeNull();
      expect(screen.queryByTestId('onboarding-screen')).toBeNull();
      expect(await AsyncStorage.getItem(key)).toBe('{broken');
    },
  );

  it('shows Retry when the launch reads hang for 15 s', async () => {
    jest.useFakeTimers();
    jest.mocked(readStoredLocale).mockReturnValue(new Promise(() => undefined));
    const screen = render(<RootNavigator />);
    act(() => {
      jest.advanceTimersByTime(BOOTSTRAP_CAP_MS - 1);
    });
    expect(splash(screen)?.props.shown).toBe(true);
    expect(screen.queryByTestId('navigation-load-failed')).toBeNull();
    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(splash(screen)?.props.shown).toBe(false);
    expect(screen.getByTestId('navigation-load-failed')).toBeTruthy();
    expect(hideSystemSplash).toHaveBeenCalled();
  });

  it('gives every Retry its own 15 s before offering Retry again', async () => {
    jest.useFakeTimers();
    jest.mocked(readStoredLocale).mockReturnValue(new Promise(() => undefined));
    const screen = render(<RootNavigator />);
    act(() => {
      jest.advanceTimersByTime(BOOTSTRAP_CAP_MS);
    });
    expect(screen.getByTestId('navigation-load-failed')).toBeTruthy();

    // The retried read hangs too.
    act(() => {
      fireEvent.press(screen.getByTestId('navigation-retry'));
    });
    expect(screen.queryByTestId('navigation-load-failed')).toBeNull();
    act(() => {
      jest.advanceTimersByTime(BOOTSTRAP_CAP_MS - 1);
    });
    expect(screen.queryByTestId('navigation-load-failed')).toBeNull();
    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(screen.getByTestId('navigation-load-failed')).toBeTruthy();
  });

  it('holds Back for onboarding, and asks to exit from its first page', async () => {
    resetTraces();
    const screen = render(<RootNavigator />);
    await waitFor(() => expect(mockOnboarding.props?.flow).toBe('fresh'));
    // Updates land as each wait ends: the fade, then the unmount after it.
    await pass(FRESH_SPLASH_MS + 300);
    await pass(700);
    expect(splash(screen)).toBeNull();
    const onboardingBack = jest.fn(() => true);
    backHandlers.unshift(onboardingBack);
    await pressBack();
    expect(onboardingBack).toHaveBeenCalledTimes(1);

    for (let i = 0; i < 3; i++) {
      act(() => mockOnboarding.props.onExit());
    }
    expect(screen.getByTestId('exit-confirmation')).toBeTruthy();
    // Keys belong to the prompt while it is up.
    expect(mockOnboarding.props.paused).toBe(true);

    // Crash reports name setup, not the Home route under it, and a chosen
    // exit leaves its own mark.
    const last = () => {
      const {label, detail} = getTraces().slice(-1)[0];
      return `${label} ${detail}`;
    };
    expect(
      getTraces()
        .filter(({label}) => label === 'nav')
        .slice(-1)[0].detail,
    ).toBe('setup depth=1');
    await pass(2000);
    await pressBack();
    expect(last()).toBe('app.exit requested');
  });
});

describe('startup screen', () => {
  const FILMS = {id: 'films', name: 'Films', type: 'movies'};

  it('keeps the splash up through the startup library until its first page is drawn', async () => {
    await seed({profiles: [profile('den', 3)], onboarded: true});
    await updateUserPreferences({startupScreen: 'films'});
    let release!: (libraries: (typeof FILMS)[]) => void;
    jest.mocked(getLibraries).mockReturnValue(
      new Promise((resolve) => {
        release = resolve;
      }) as never,
    );
    const screen = render(<RootNavigator />);
    await waitFor(() =>
      expect(screen.getByTestId('navigation-startup-library')).toBeTruthy(),
    );
    await pass(300);
    expect(splash(screen)?.props.shown).toBe(true);

    await act(async () => release([FILMS]));
    await waitFor(() =>
      expect(screen.getByTestId('library-screen')).toBeTruthy(),
    );
    expect(mockLibrary.props.libraryId).toBe('films');
    // The route has switched; the page has not drawn yet.
    expect(splash(screen)?.props.shown).toBe(true);

    act(() => mockLibrary.props.onReady());
    expect(splash(screen)?.props.shown).toBe(false);
  });

  it('falls back to Home when the startup library is gone, and holds for Home', async () => {
    await seed({profiles: [profile('den', 3)], onboarded: true});
    await updateUserPreferences({startupScreen: 'removed'});
    jest.mocked(getLibraries).mockResolvedValue([FILMS] as never);
    const screen = render(<RootNavigator />);
    await waitFor(() => expect(screen.getByTestId('home-screen')).toBeTruthy());
    await waitFor(() => expect(mockHome.props.librariesReady).toBe(true));
    await pass(300);
    expect(splash(screen)?.props.shown).toBe(true);

    act(() => mockHome.props.onReady({heroReady: 'none', rowsReady: true}));
    expect(splash(screen)?.props.shown).toBe(false);
  });
});

describe('adding a server', () => {
  it('opens the server page from Settings and returns Home when done', async () => {
    const current = profile('den', 9);
    await seed({profiles: [current, profile('nas', 2)], onboarded: true});
    const screen = render(<RootNavigator />);
    await waitFor(() => expect(screen.getByTestId('home-screen')).toBeTruthy());
    const rail = screen
      .getAllByTestId('native-host')
      .find(({props}) => typeof props.items === 'string')!;
    fireEvent(rail, 'onSelect', {nativeEvent: {id: 'settings'}});
    await waitFor(() =>
      expect(screen.getByTestId('settings-screen')).toBeTruthy(),
    );

    await act(async () => {
      fireEvent.press(screen.getByTestId('mock-add-server'));
    });
    await waitFor(() => expect(mockOnboarding.props?.flow).toBe('pickServer'));
    expect(
      mockOnboarding.props.savedProfiles.map((p: ServerProfile) => p.id),
    ).toEqual(['den', 'nas']);

    // Back from its first page returns to Settings.
    act(() => mockOnboarding.props.onExit());
    await waitFor(() =>
      expect(screen.getByTestId('settings-screen')).toBeTruthy(),
    );

    await act(async () => {
      fireEvent.press(screen.getByTestId('mock-add-server'));
    });
    await waitFor(() => expect(mockOnboarding.props?.flow).toBe('pickServer'));
    const added = profile('cabin', 50);
    await upsertServerProfile(added);
    await updateServerCapabilities(serverCapabilityKey(added.serverUrl), {
      serverSetupDone: true,
    });
    act(() => mockOnboarding.props.onConnected(added));
    expect(screen.getByTestId('onboarding-screen')).toBeTruthy();
    await act(async () => mockOnboarding.props.onFinished());
    await waitFor(() => expect(screen.getByTestId('home-screen')).toBeTruthy());
    expect(mockHome.props.serverProfile.id).toBe('cabin');
  });

  it('never shows Home for a newly picked server before its questions', async () => {
    const current = profile('den', 9);
    await seed({profiles: [current], onboarded: true});
    const screen = render(<RootNavigator />);
    await waitFor(() => expect(screen.getByTestId('home-screen')).toBeTruthy());
    const rail = screen
      .getAllByTestId('native-host')
      .find(({props}) => typeof props.items === 'string')!;
    fireEvent(rail, 'onSelect', {nativeEvent: {id: 'settings'}});
    await waitFor(() =>
      expect(screen.getByTestId('settings-screen')).toBeTruthy(),
    );
    await act(async () => {
      fireEvent.press(screen.getByTestId('mock-add-server'));
    });
    await waitFor(() => expect(mockOnboarding.props?.flow).toBe('pickServer'));

    // A server nobody answered for: its questions come before its Home.
    const added = profile('nas', 50);
    await upsertServerProfile(added);
    await act(async () => mockOnboarding.props.onConnected(added));
    await act(async () => mockOnboarding.props.onFinished());
    await waitFor(() =>
      expect(mockOnboarding.props?.flow).toBe('serverQuestions'),
    );
    expect(mockOnboarding.props.profile.id).toBe('nas');
    await pass(50);
    expect(mockHome.servers).not.toContain('nas');
  });

  it('hands upgrade questions the saved server identity before routing', async () => {
    const server = {...profile('a', 9), serverUrl: 'http://a.tail.ts.net:8096'};
    jest.mocked(routeServerUrl).mockReturnValue('http://localhost:18080');
    try {
      await seed({profiles: [server]});
      render(<RootNavigator />);
      await waitFor(() => expect(mockOnboarding.props?.flow).toBe('questions'));
      expect(mockOnboarding.props.profile.serverUrl).toBe(server.serverUrl);
    } finally {
      jest.mocked(routeServerUrl).mockImplementation((url) => url);
    }
  });

  it('shows Home after switching between two tailnet servers', async () => {
    jest
      .mocked(routeServerUrl)
      .mockImplementation((url) =>
        url.includes('.ts.net') ? 'http://127.0.0.1:18080' : url,
      );
    try {
      const a = {...profile('a', 9), serverUrl: 'http://a.tail.ts.net:8096'};
      const b = {...profile('b', 2), serverUrl: 'http://b.tail.ts.net:8096'};
      await seed({profiles: [a, b], onboarded: true});
      // No loopback capability record. Each saved server has its own
      // completed setup and independent library exclusions.
      await updateUserPreferences({
        homeRowHiddenLibraries: {
          [serverCapabilityKey(a.serverUrl)]: ['movies'],
          [serverCapabilityKey(b.serverUrl)]: ['shows'],
        },
      });
      const screen = render(<RootNavigator />);
      await waitFor(() =>
        expect(screen.getByTestId('home-screen')).toBeTruthy(),
      );
      expect(mockHome.props.rowHiddenLibraryIds).toEqual(['movies']);
      // The profile switcher opens over Home, so Home never leaves the route.
      const rail = screen
        .getAllByTestId('native-host')
        .find(({props}) => typeof props.items === 'string')!;
      fireEvent(rail, 'onSelect', {nativeEvent: {id: 'profile'}});
      const other = await waitFor(() =>
        screen.getByTestId('profile-switcher-b'),
      );
      await act(async () => {
        fireEvent.press(other);
      });
      await waitFor(() => expect(mockHome.props?.serverProfile.id).toBe('b'));
      expect(mockHome.props.rowHiddenLibraryIds).toEqual(['shows']);
      expect(screen.getByTestId('home-screen')).toBeTruthy();
    } finally {
      jest.mocked(routeServerUrl).mockImplementation((url) => url);
    }
  });
});

describe('launch rules', () => {
  const landing = {
    loading: false as boolean,
    bootstrapFailed: false,
    setupFlow: null,
    startupPending: false,
    homeShows: true,
    libraryShows: false,
    capabilitiesKnown: true,
  };

  it('lands on Home only once the server record is known', () => {
    expect(launchLanding(landing)).toBe('home');
    expect(launchLanding({...landing, capabilitiesKnown: false})).toBe(
      'pending',
    );
    expect(launchLanding({...landing, homeShows: false})).toBe('other');
    expect(
      launchLanding({...landing, homeShows: false, startupPending: true}),
    ).toBe('pending');
    expect(
      launchLanding({...landing, homeShows: false, libraryShows: true}),
    ).toBe('library');
    expect(launchLanding({...landing, loading: true})).toBe('pending');
    expect(
      launchLanding({...landing, loading: true, bootstrapFailed: true}),
    ).toBe('other');
    expect(
      launchLanding({...landing, setupFlow: setupFlowFor('fresh', [])}),
    ).toBe('fresh');
    expect(
      launchLanding({...landing, setupFlow: setupFlowFor('pickServer', [])}),
    ).toBe('other');
  });

  it('asks the personal questions before the server ones, and nothing once both are done', () => {
    expect(questionsAtHome(false, null)).toBe('questions');
    expect(questionsAtHome(true, null)).toBeNull();
    expect(
      questionsAtHome(true, {serverSetupDone: false} as ServerCapabilities),
    ).toBe('serverQuestions');
    expect(
      questionsAtHome(true, {serverSetupDone: true} as ServerCapabilities),
    ).toBeNull();
    expect(setupFlowFor('questions', [])).toBeNull();
  });
});
