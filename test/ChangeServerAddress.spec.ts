jest.mock('@amazon-devices/react-native-kepler', () => {
  const store = new Map<string, string>();
  return {
    AsyncStorage: {
      getItem: jest.fn(async (key: string) => store.get(key) ?? null),
      setItem: jest.fn(async (key: string, value: string) => {
        store.set(key, value);
      }),
    },
  };
});

import {
  changeServerAddress,
  readServerProfiles,
  writeServerProfiles,
} from '../src/services/storage';
import type {ServerProfile} from '../src/services/storage';

const profile = (id: string, serverUrl: string): ServerProfile => ({
  accessToken: `token-${id}`,
  id,
  lastUsed: 1,
  name: 'Home',
  serverType: 'jellyfin',
  serverUrl,
  userId: `user-${id}`,
});

it('moves every account on a server to the new address and keeps the rest', async () => {
  await writeServerProfiles([
    profile('a', 'http://old.example:8096'),
    profile('b', 'http://old.example:8096'),
    profile('c', 'http://other.example:8096'),
  ]);
  await changeServerAddress(
    'http://old.example:8096',
    'http://new.example:8096',
  );
  const saved = await readServerProfiles();
  expect(saved.map((p) => [p.id, p.serverUrl, p.name, p.accessToken])).toEqual([
    ['a', 'http://new.example:8096', 'Home', 'token-a'],
    ['b', 'http://new.example:8096', 'Home', 'token-b'],
    ['c', 'http://other.example:8096', 'Home', 'token-c'],
  ]);
});
