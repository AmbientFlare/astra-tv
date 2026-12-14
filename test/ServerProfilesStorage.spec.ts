export {};

const mockStorage = new Map<string, string>();
const mockGetItem = jest.fn(
  async (key: string) => mockStorage.get(key) ?? null,
);
const mockSetItem = jest.fn(async (key: string, value: string) => {
  mockStorage.set(key, value);
});
jest.mock('@amazon-devices/react-native-async-storage__async-storage', () => ({
  __esModule: true,
  default: {
    getItem: mockGetItem,
    setItem: mockSetItem,
    removeItem: jest.fn(async (key: string) => mockStorage.delete(key)),
  },
}));

const profile = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  name: id,
  serverUrl: `https://${id}.example.com`,
  serverType: 'jellyfin' as const,
  userId: `user-${id}`,
  accessToken: `token-${id}`,
  lastUsed: 1,
  ...overrides,
});

const load = () => require('../src/services/storage');
const KEY = 'astra.serverProfiles.v1';

beforeEach(() => {
  jest.resetModules();
  jest.clearAllMocks();
  mockStorage.clear();
  mockGetItem.mockImplementation(async (key) => mockStorage.get(key) ?? null);
  mockSetItem.mockImplementation(async (key, value) => {
    mockStorage.set(key, value);
  });
});

describe('saved server profile recovery', () => {
  it('returns valid records and preserves malformed records through mutations', async () => {
    const malformed = {id: 'broken', serverUrl: 42, privateField: 'keep'};
    mockStorage.set(
      KEY,
      JSON.stringify({version: 1, servers: [profile('one'), malformed]}),
    );
    const storage = load();

    expect(await storage.readServerProfiles()).toEqual([profile('one')]);
    await storage.signOutServerProfile('one');

    expect(JSON.parse(mockStorage.get(KEY)!).servers).toEqual([
      {...profile('one'), accessToken: ''},
    ]);
    await storage.removeServerProfile('one');
    expect(await storage.readServerProfiles()).toEqual([]);
    expect(JSON.parse(mockStorage.get(KEY)!).unreadableServers).toEqual([
      malformed,
    ]);
  });

  it('rejects a v1 record when every saved profile is malformed', async () => {
    mockStorage.set(
      KEY,
      JSON.stringify({version: 1, servers: [{id: 'broken'}]}),
    );
    await expect(load().readServerProfiles()).rejects.toThrow(
      'Unable to read saved server profiles.',
    );
  });

  it('serializes concurrent sign-out and address changes without losing either', async () => {
    mockStorage.set(
      KEY,
      JSON.stringify({version: 1, servers: [profile('one')]}),
    );
    const storage = load();
    await Promise.all([
      storage.signOutServerProfile('one'),
      storage.changeServerAddress(
        'https://one.example.com',
        'https://new.example.com',
      ),
    ]);

    expect(await storage.readServerProfiles()).toEqual([
      profile('one', {serverUrl: 'https://new.example.com', accessToken: ''}),
    ]);
  });

  it('continues processing profile mutations after a storage write fails', async () => {
    mockStorage.set(
      KEY,
      JSON.stringify({version: 1, servers: [profile('one')]}),
    );
    const storage = load();
    mockSetItem.mockRejectedValueOnce(new Error('storage unavailable'));

    await expect(storage.signOutServerProfile('one')).rejects.toThrow(
      'storage unavailable',
    );
    await storage.changeServerAddress(
      'https://one.example.com',
      'https://new.example.com',
    );

    expect(await storage.readServerProfiles()).toEqual([
      profile('one', {serverUrl: 'https://new.example.com'}),
    ]);
  });
});
