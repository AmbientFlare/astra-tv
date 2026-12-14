import AsyncStorage from '@amazon-devices/react-native-async-storage__async-storage';
import {
  decideLaunchFlow,
  markOnboardingDone,
  ONBOARDING_KEY,
  readOnboardingDone,
} from '../src/services/onboarding';
import {
  defaultServerCapabilities,
  getServerCapabilities,
} from '../src/services/serverCapabilities';

jest.mock('@amazon-devices/react-native-kepler', () => {
  const store = new Map<string, string>();
  return {
    AsyncStorage: {
      __store: store,
      clear: jest.fn(async () => {
        store.clear();
      }),
      getItem: jest.fn(async (key: string) => store.get(key) ?? null),
      removeItem: jest.fn(async (key: string) => {
        store.delete(key);
      }),
      setItem: jest.fn(async (key: string, value: string) => {
        store.set(key, value);
      }),
    },
  };
});

const base = {
  profiles: 1,
  onboardingDone: true,
  hasCurrentServer: true,
  serverSetupDone: true as boolean | null,
};

describe('decideLaunchFlow', () => {
  it('sends a fresh install to the full flow', () => {
    expect(
      decideLaunchFlow({
        profiles: 0,
        onboardingDone: false,
        hasCurrentServer: false,
        serverSetupDone: null,
      }),
    ).toBe('fresh');
  });

  it('asks an upgrader with servers and no marker the personal questions', () => {
    expect(
      decideLaunchFlow({...base, profiles: 2, onboardingDone: false}),
    ).toBe('questions');
  });

  it('asks for a server when the marker is set and all servers are gone', () => {
    expect(
      decideLaunchFlow({
        ...base,
        profiles: 0,
        hasCurrentServer: false,
        serverSetupDone: null,
      }),
    ).toBe('pickServer');
  });

  it('asks for a server when automatic sign-in is off', () => {
    expect(
      decideLaunchFlow({
        ...base,
        profiles: 2,
        hasCurrentServer: false,
        serverSetupDone: null,
      }),
    ).toBe('pickServer');
  });

  it('asks only the server questions when the server was never asked', () => {
    expect(decideLaunchFlow({...base, serverSetupDone: false})).toBe(
      'serverQuestions',
    );
  });

  it('goes home when everything is done', () => {
    expect(decideLaunchFlow(base)).toBe('home');
  });

  it('goes home while capabilities are not read yet', () => {
    expect(decideLaunchFlow({...base, serverSetupDone: null})).toBe('home');
  });
});

describe('onboarding marker', () => {
  beforeEach(() => AsyncStorage.clear());

  it('reads false when the key is missing', async () => {
    await expect(readOnboardingDone()).resolves.toBe(false);
  });

  it('reads true after it is marked done', async () => {
    await markOnboardingDone();
    expect(await AsyncStorage.getItem(ONBOARDING_KEY)).toBe('done');
    await expect(readOnboardingDone()).resolves.toBe(true);
  });

  it('rejects when storage fails, so it is never taken for a fresh install', async () => {
    (AsyncStorage.getItem as jest.Mock).mockRejectedValueOnce(new Error('io'));
    await expect(readOnboardingDone()).rejects.toThrow('io');
  });
});

describe('serverSetupDone capability', () => {
  beforeEach(() => AsyncStorage.clear());

  it('defaults to false', () => {
    expect(defaultServerCapabilities.serverSetupDone).toBe(false);
  });

  it('reads false from a stored record that predates the field', async () => {
    await AsyncStorage.setItem(
      'astra.serverCapabilities.v1',
      JSON.stringify({
        version: 1,
        servers: {'http://nas:8096': {videoTranscode: 'cpu'}},
      }),
    );
    const caps = await getServerCapabilities('http://nas:8096');
    expect(caps.videoTranscode).toBe('cpu');
    expect(caps.serverSetupDone).toBe(false);
  });
});
