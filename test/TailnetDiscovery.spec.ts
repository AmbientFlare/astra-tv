/**
 * Once the TV is on the viewer's tailnet, the server page also lists Jellyfin
 * servers running on their other tailnet devices, next to the ones found on
 * the local network. The search runs in the background and is polled, so the
 * app stays responsive while slow devices are asked.
 */
const mockTunnel = {state: 2};
// Starting a search: 0 started, -1 tunnel not running, -2 already searching.
const mockStartSearch = jest.fn((_port: number, _timeoutMs: number) => 0);
// The search's JSON, or '' while it is still running.
const mockSearchResult = jest.fn(() => '[]');

jest.mock('@astra/tailnet', () => ({
  hasRoute: () => -1,
  isAvailable: () => true,
  serverSearchResult: () => mockSearchResult(),
  setTarget: () => 0,
  signOut: () => 0,
  start: () => 0,
  startServerSearch: (port: number, timeoutMs: number) =>
    mockStartSearch(port, timeoutMs),
  status: () => ({state: mockTunnel.state}),
  stop: () => true,
}));
jest.mock('@amazon-devices/react-native-kepler', () => ({
  AsyncStorage: {
    getItem: async () => null,
    setItem: async () => undefined,
    multiRemove: async () => undefined,
  },
}));

import {findTailnetServers, mergeDiscovered} from '../src/services/tailnet';
import type {DiscoveredServer} from '../src/services/jellyfin/types';

const DEN = {address: 'http://100.101.1.2:8096', id: 'aaa', name: 'Den'};
const CABIN = {address: 'http://100.101.1.3:8096', id: 'bbb', name: 'Cabin'};

/** Let the polling run to its end, however long that takes. */
const settle = async <T>(promise: Promise<T>): Promise<T> => {
  await jest.advanceTimersByTimeAsync(60_000);
  return promise;
};

beforeEach(() => {
  jest.useFakeTimers();
  mockTunnel.state = 2;
  mockStartSearch.mockReset();
  mockStartSearch.mockReturnValue(0);
  mockSearchResult.mockReset();
  mockSearchResult.mockReturnValue('[]');
});

afterEach(() => {
  jest.useRealTimers();
});

describe('findTailnetServers', () => {
  it('returns the servers once the search finishes, marked as on the tailnet', async () => {
    mockSearchResult
      .mockReturnValueOnce('')
      .mockReturnValueOnce('')
      .mockReturnValue(JSON.stringify([DEN, CABIN]));
    let result: DiscoveredServer[] | undefined;
    findTailnetServers().then((r) => {
      result = r;
    });
    expect(mockStartSearch).toHaveBeenCalledWith(8096, 4000);
    await jest.advanceTimersByTimeAsync(500);
    expect(result).toBeUndefined();
    await jest.advanceTimersByTimeAsync(250);
    expect(result).toEqual([
      {...DEN, via: 'tailnet'},
      {...CABIN, via: 'tailnet'},
    ]);
    expect(mockSearchResult).toHaveBeenCalledTimes(3);
  });

  it('does not block: the search is started, not waited on', () => {
    mockSearchResult.mockReturnValue('');
    findTailnetServers();
    expect(mockStartSearch).toHaveBeenCalledTimes(1);
    expect(mockSearchResult).not.toHaveBeenCalled();
  });

  it('stops polling when the viewer leaves discovery', async () => {
    mockSearchResult.mockReturnValue('');
    let active = true;
    const pending = findTailnetServers(4000, () => active);
    await jest.advanceTimersByTimeAsync(250);
    active = false;
    await expect(settle(pending)).resolves.toEqual([]);
    expect(mockSearchResult).toHaveBeenCalledTimes(1);
  });

  it('passes a custom time limit on', async () => {
    await settle(findTailnetServers(1500));
    expect(mockStartSearch).toHaveBeenCalledWith(8096, 1500);
  });

  it('gives up with nothing a second after the time limit', async () => {
    mockSearchResult.mockReturnValue('');
    let result: DiscoveredServer[] | undefined;
    findTailnetServers(2000).then((r) => {
      result = r;
    });
    await jest.advanceTimersByTimeAsync(2750);
    expect(result).toBeUndefined();
    await jest.advanceTimersByTimeAsync(250);
    expect(result).toEqual([]);
    const polls = mockSearchResult.mock.calls.length;
    await jest.advanceTimersByTimeAsync(5000);
    expect(mockSearchResult).toHaveBeenCalledTimes(polls);
  });

  it('is empty when the tunnel is not running', async () => {
    mockStartSearch.mockReturnValue(-1);
    await expect(settle(findTailnetServers())).resolves.toEqual([]);
    expect(mockSearchResult).not.toHaveBeenCalled();
  });

  it('is empty without starting a search while not signed in', async () => {
    mockTunnel.state = 0;
    await expect(settle(findTailnetServers())).resolves.toEqual([]);
    mockTunnel.state = 3;
    await expect(settle(findTailnetServers())).resolves.toEqual([]);
    expect(mockStartSearch).not.toHaveBeenCalled();
  });

  it('waits for a search that is already running', async () => {
    mockStartSearch.mockReturnValue(-2);
    mockSearchResult
      .mockReturnValueOnce('')
      .mockReturnValue(JSON.stringify([DEN]));
    await expect(settle(findTailnetServers())).resolves.toEqual([
      {...DEN, via: 'tailnet'},
    ]);
  });

  it('is empty for a reply that is not JSON or not a list', async () => {
    mockSearchResult.mockReturnValue('[{"address":');
    await expect(settle(findTailnetServers())).resolves.toEqual([]);
    mockSearchResult.mockReturnValue('{"address":"http://100.101.1.2:8096"}');
    await expect(settle(findTailnetServers())).resolves.toEqual([]);
  });

  it('is empty when a native call throws', async () => {
    mockStartSearch.mockImplementationOnce(() => {
      throw new Error('boom');
    });
    await expect(settle(findTailnetServers())).resolves.toEqual([]);
    mockSearchResult.mockImplementation(() => {
      throw new Error('boom');
    });
    await expect(settle(findTailnetServers())).resolves.toEqual([]);
  });

  it('skips entries without an id or address', async () => {
    mockSearchResult.mockReturnValue(
      JSON.stringify([
        {address: 'http://100.101.1.2:8096', id: '', name: 'No id'},
        {id: 'ccc', name: 'No address'},
        null,
        {address: 'http://100.101.1.4:8096', id: 'ddd', name: 'Good'},
      ]),
    );
    await expect(settle(findTailnetServers())).resolves.toEqual([
      {
        address: 'http://100.101.1.4:8096',
        id: 'ddd',
        name: 'Good',
        via: 'tailnet',
      },
    ]);
  });

  it('names a server by its address when it gave no name', async () => {
    mockSearchResult.mockReturnValue(
      JSON.stringify([{address: 'http://100.101.1.2:8096', id: 'aaa'}]),
    );
    await expect(settle(findTailnetServers())).resolves.toEqual([
      {
        address: 'http://100.101.1.2:8096',
        id: 'aaa',
        name: 'http://100.101.1.2:8096',
        via: 'tailnet',
      },
    ]);
  });
});

describe('mergeDiscovered', () => {
  const lan = (id: string, address: string): DiscoveredServer => ({
    id,
    name: `LAN ${id}`,
    address,
    via: 'lan',
  });
  const tail = (id: string, address: string): DiscoveredServer => ({
    id,
    name: `Tailnet ${id}`,
    address,
    via: 'tailnet',
  });

  it('lists local servers first, then tailnet ones', () => {
    expect(
      mergeDiscovered(
        [lan('a', 'http://192.168.1.5:8096')],
        [tail('b', 'http://100.101.1.2:8096')],
      ),
    ).toEqual([
      lan('a', 'http://192.168.1.5:8096'),
      tail('b', 'http://100.101.1.2:8096'),
    ]);
  });

  it('keeps the local entry when a server is found both ways', () => {
    expect(
      mergeDiscovered(
        [
          lan('a', 'http://192.168.1.5:8096'),
          lan('c', 'http://192.168.1.6:8096'),
        ],
        [
          tail('b', 'http://100.101.1.2:8096'),
          tail('a', 'http://100.101.1.9:8096'),
        ],
      ),
    ).toEqual([
      lan('a', 'http://192.168.1.5:8096'),
      lan('c', 'http://192.168.1.6:8096'),
      tail('b', 'http://100.101.1.2:8096'),
    ]);
  });

  it('lists a server once even if one search found it twice', () => {
    expect(
      mergeDiscovered(
        [],
        [
          tail('b', 'http://100.101.1.2:8096'),
          tail('b', 'http://100.101.1.3:8096'),
        ],
      ),
    ).toEqual([tail('b', 'http://100.101.1.2:8096')]);
  });

  it('handles empty lists', () => {
    expect(mergeDiscovered([], [])).toEqual([]);
  });
});
