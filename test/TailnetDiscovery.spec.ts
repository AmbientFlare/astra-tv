/**
 * Once the TV is on the viewer's tailnet, the server page also lists Jellyfin
 * servers running on their other tailnet devices, next to the ones found on
 * the local network.
 */
const mockTunnel = {state: 2};
// What the native search returns: JSON text, or '' when it could not run.
const mockFindServers = jest.fn((_port: number, _timeoutMs: number) => '[]');

jest.mock('@astra/tailnet', () => ({
  findServers: (port: number, timeoutMs: number) =>
    mockFindServers(port, timeoutMs),
  hasRoute: () => -1,
  isAvailable: () => true,
  setTarget: () => 0,
  signOut: () => 0,
  start: () => 0,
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

beforeEach(() => {
  mockTunnel.state = 2;
  mockFindServers.mockReset();
  mockFindServers.mockReturnValue('[]');
});

describe('findTailnetServers', () => {
  it('lists the servers the tunnel found, marked as on the tailnet', async () => {
    mockFindServers.mockReturnValue(
      JSON.stringify([
        {address: 'http://100.101.1.2:8096', id: 'aaa', name: 'Den'},
        {address: 'http://100.101.1.3:8096', id: 'bbb', name: 'Cabin'},
      ]),
    );
    await expect(findTailnetServers()).resolves.toEqual([
      {
        address: 'http://100.101.1.2:8096',
        id: 'aaa',
        name: 'Den',
        via: 'tailnet',
      },
      {
        address: 'http://100.101.1.3:8096',
        id: 'bbb',
        name: 'Cabin',
        via: 'tailnet',
      },
    ]);
    expect(mockFindServers).toHaveBeenCalledWith(8096, 4000);
  });

  it('passes a custom time limit on', async () => {
    await findTailnetServers(1500);
    expect(mockFindServers).toHaveBeenCalledWith(8096, 1500);
  });

  it('is empty when the tunnel is not running, without searching', async () => {
    mockTunnel.state = 0;
    await expect(findTailnetServers()).resolves.toEqual([]);
    mockTunnel.state = 3;
    await expect(findTailnetServers()).resolves.toEqual([]);
    expect(mockFindServers).not.toHaveBeenCalled();
  });

  it('is empty when the search could not run', async () => {
    mockFindServers.mockReturnValue('');
    await expect(findTailnetServers()).resolves.toEqual([]);
  });

  it('is empty for a reply that is not JSON or not a list', async () => {
    mockFindServers.mockReturnValue('[{"address":');
    await expect(findTailnetServers()).resolves.toEqual([]);
    mockFindServers.mockReturnValue('{"address":"http://100.101.1.2:8096"}');
    await expect(findTailnetServers()).resolves.toEqual([]);
  });

  it('is empty when the native call throws', async () => {
    mockFindServers.mockImplementation(() => {
      throw new Error('boom');
    });
    await expect(findTailnetServers()).resolves.toEqual([]);
  });

  it('skips entries without an id or address', async () => {
    mockFindServers.mockReturnValue(
      JSON.stringify([
        {address: 'http://100.101.1.2:8096', id: '', name: 'No id'},
        {id: 'ccc', name: 'No address'},
        null,
        {address: 'http://100.101.1.4:8096', id: 'ddd', name: 'Good'},
      ]),
    );
    await expect(findTailnetServers()).resolves.toEqual([
      {
        address: 'http://100.101.1.4:8096',
        id: 'ddd',
        name: 'Good',
        via: 'tailnet',
      },
    ]);
  });

  it('names a server by its address when it gave no name', async () => {
    mockFindServers.mockReturnValue(
      JSON.stringify([{address: 'http://100.101.1.2:8096', id: 'aaa'}]),
    );
    await expect(findTailnetServers()).resolves.toEqual([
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
