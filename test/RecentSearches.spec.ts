jest.mock('../src/services/deviceIdentity', () => ({
  initializeDeviceIdentity: jest.fn(async () => 'test-installation'),
  getDeviceId: () => 'test-installation',
}));

import AsyncStorage from '@amazon-devices/react-native-async-storage__async-storage';
import {searchItems} from '../src/services/jellyfin/items';
import {
  addRecentSearch,
  clearRecentSearches,
  readRecentSearches,
  recentSearchKey,
  ServerProfile,
} from '../src/services/storage';

const profile = (over: Partial<ServerProfile> = {}): ServerProfile => ({
  id: 'srv-1',
  name: 'Test',
  serverUrl: 'https://media.example.com',
  serverType: 'jellyfin',
  userId: 'user-1',
  accessToken: 't',
  lastUsed: 0,
  ...over,
});

describe('recent searches', () => {
  beforeEach(() => AsyncStorage.clear());

  it('builds the key from the profile id and user id', () => {
    expect(recentSearchKey(profile())).toBe('srv-1:user-1');
  });

  it('adding a term twice keeps one copy at the top', async () => {
    await addRecentSearch('k', 'Zebra');
    await addRecentSearch('k', 'Yak');
    expect(await addRecentSearch('k', 'zebra')).toEqual(['zebra', 'Yak']);
    expect(await readRecentSearches('k')).toEqual(['zebra', 'Yak']);
  });

  it('trims and ignores terms under 2 characters', async () => {
    await addRecentSearch('k', '  ab  ');
    await addRecentSearch('k', ' a ');
    expect(await readRecentSearches('k')).toEqual(['ab']);
  });

  it('keeps at most 10', async () => {
    for (let i = 0; i < 12; i++) await addRecentSearch('k', `term${i}`);
    const list = await readRecentSearches('k');
    expect(list).toHaveLength(10);
    expect(list[0]).toBe('term11');
  });

  it('two profiles keep separate lists', async () => {
    await addRecentSearch('a', 'alpha');
    await addRecentSearch('b', 'beta');
    expect(await readRecentSearches('a')).toEqual(['alpha']);
    expect(await readRecentSearches('b')).toEqual(['beta']);
  });

  it('clear empties only that profile', async () => {
    await addRecentSearch('a', 'alpha');
    await addRecentSearch('b', 'beta');
    await clearRecentSearches('a');
    expect(await readRecentSearches('a')).toEqual([]);
    expect(await readRecentSearches('b')).toEqual(['beta']);
  });
});

describe('searchItems', () => {
  it('asks for the wider type list', async () => {
    const urls: URL[] = [];
    global.fetch = jest.fn(async (url: string) => {
      urls.push(new URL(url));
      return {ok: true, status: 200, text: async () => '{"Items":[]}'};
    }) as unknown as typeof fetch;
    await searchItems('https://media.example.com', 't', 'u', 'ab');
    expect(urls[0].searchParams.get('IncludeItemTypes')).toBe(
      'Movie,Series,Episode,Video,MusicVideo,Trailer',
    );
  });
});
