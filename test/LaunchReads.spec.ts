import {
  getUserPreferences,
  lastUsedServerProfile,
  readServerProfiles,
  ServerProfile,
} from '../src/services/storage';
import {readStoredLocale} from '../src/i18n';
import {readOnboardingDone} from '../src/services/onboarding';
import {
  startLaunchReads,
  takeLaunchReads,
} from '../src/services/startup/launchReads';

jest.mock('../src/services/storage', () => ({
  ...jest.requireActual('../src/services/storage'),
  getUserPreferences: jest.fn(),
  readServerProfiles: jest.fn(),
}));
jest.mock('../src/services/onboarding', () => ({
  ...jest.requireActual('../src/services/onboarding'),
  readOnboardingDone: jest.fn(),
}));
jest.mock('../src/i18n', () => ({
  ...jest.requireActual('../src/i18n'),
  readStoredLocale: jest.fn(),
}));

const profile = (id: string, lastUsed: number, accessToken = 'token') =>
  ({
    id,
    name: 'Sample Server',
    serverUrl: 'http://media.example',
    serverType: 'jellyfin',
    userId: `user-${id}`,
    accessToken,
    lastUsed,
  } as ServerProfile);

const preferences = {autoSignIn: 'mostRecent'};
const SAVED = [profile('a', 1)];

const pending = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return {promise, resolve};
};

beforeEach(() => {
  jest.mocked(readServerProfiles).mockReset().mockResolvedValue(SAVED);
  jest.mocked(readStoredLocale).mockReset().mockResolvedValue('en');
  jest.mocked(readOnboardingDone).mockReset().mockResolvedValue(true);
  jest
    .mocked(getUserPreferences)
    .mockReset()
    .mockResolvedValue(preferences as never);
  // Nothing left over from an earlier test.
  takeLaunchReads();
  jest.clearAllMocks();
});

it('asks for the servers, the language, the settings and onboarding together', () => {
  const profiles = pending<ServerProfile[]>();
  jest.mocked(readServerProfiles).mockReturnValueOnce(profiles.promise);
  startLaunchReads();
  // All three are in flight before the first has answered.
  expect(readServerProfiles).toHaveBeenCalledTimes(1);
  expect(readStoredLocale).toHaveBeenCalledTimes(1);
  expect(getUserPreferences).toHaveBeenCalledTimes(1);
  expect(readOnboardingDone).toHaveBeenCalledTimes(1);
  profiles.resolve(SAVED);
});

it('hands the started reads over without reading again', async () => {
  startLaunchReads();
  const reads = takeLaunchReads();
  await expect(reads.profiles).resolves.toBe(SAVED);
  await expect(reads.storedLocale).resolves.toBe('en');
  await expect(reads.preferences).resolves.toBe(preferences);
  await expect(reads.onboardingDone).resolves.toBe(true);
  expect(readServerProfiles).toHaveBeenCalledTimes(1);
  expect(readOnboardingDone).toHaveBeenCalledTimes(1);
  expect(readStoredLocale).toHaveBeenCalledTimes(1);
  expect(getUserPreferences).toHaveBeenCalledTimes(1);
});

it('reads afresh when nothing was started, and for every later take', async () => {
  startLaunchReads();
  takeLaunchReads();
  const again = takeLaunchReads();
  await expect(again.profiles).resolves.toBe(SAVED);
  expect(readServerProfiles).toHaveBeenCalledTimes(2);
  expect(getUserPreferences).toHaveBeenCalledTimes(2);
});

it('reads again when an early read failed', async () => {
  jest
    .mocked(readServerProfiles)
    .mockRejectedValueOnce(new Error('storage busy'));
  jest
    .mocked(getUserPreferences)
    .mockRejectedValueOnce(new Error('storage busy'));
  jest
    .mocked(readOnboardingDone)
    .mockRejectedValueOnce(new Error('storage busy'));
  startLaunchReads();
  const reads = takeLaunchReads();
  await expect(reads.profiles).resolves.toBe(SAVED);
  await expect(reads.preferences).resolves.toBe(preferences);
  await expect(reads.onboardingDone).resolves.toBe(true);
  expect(readServerProfiles).toHaveBeenCalledTimes(2);
  expect(readOnboardingDone).toHaveBeenCalledTimes(2);
});

it('picks the most recently used signed-in profile', () => {
  expect(lastUsedServerProfile([])).toBeNull();
  expect(
    lastUsedServerProfile([
      profile('old', 1),
      profile('signed-out', 9, ''),
      profile('new', 5),
    ])?.id,
  ).toBe('new');
});
