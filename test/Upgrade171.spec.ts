import {AsyncStorage} from '@amazon-devices/react-native-kepler';
import {readServerProfiles, upsertServerProfile} from '../src/services/storage';

jest.mock('@amazon-devices/react-native-kepler', () => {
  const store = new Map<string, string>();
  return {
    AsyncStorage: {
      clear: jest.fn(async () => store.clear()),
      getItem: jest.fn(async (key: string) => store.get(key) ?? null),
      setItem: jest.fn(async (key: string, value: string) => {
        store.set(key, value);
      }),
      removeItem: jest.fn(async (key: string) => {
        store.delete(key);
      }),
    },
  };
});

describe('upgrade from the 1.7.1 server profile record', () => {
  beforeEach(() => AsyncStorage.clear());

  it('preserves existing signed-in profiles and tokens while adding another account', async () => {
    const legacyProfile = {
      id: 'synthetic-profile-171',
      name: 'Synthetic Media',
      serverUrl: 'https://media.example.test/',
      serverType: 'jellyfin',
      username: 'synthetic-user',
      userId: 'synthetic-user-id',
      accessToken: 'synthetic-token-171',
      lastUsed: 1710000000000,
    };
    await AsyncStorage.setItem(
      'astra.serverProfiles.v1',
      JSON.stringify({version: 1, servers: [legacyProfile]}),
    );

    expect(await readServerProfiles()).toEqual([
      {...legacyProfile, serverUrl: 'https://media.example.test'},
    ]);

    await upsertServerProfile({
      id: 'synthetic-profile-new',
      name: 'Synthetic Media',
      serverUrl: 'https://media.example.test',
      serverType: 'jellyfin',
      username: 'second-user',
      userId: 'second-user-id',
      accessToken: 'synthetic-token-new',
      lastUsed: 1720000000000,
    });

    const profiles = await readServerProfiles();
    expect(profiles).toHaveLength(2);
    expect(profiles.find(({id}) => id === legacyProfile.id)).toMatchObject({
      userId: legacyProfile.userId,
      accessToken: legacyProfile.accessToken,
    });
    expect(
      profiles.find(({id}) => id === 'synthetic-profile-new')?.accessToken,
    ).toBe('synthetic-token-new');
  });
});
