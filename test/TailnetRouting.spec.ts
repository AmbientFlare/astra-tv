const mockSetTarget = jest.fn((_target: string) => 0);
// What the tunnel says about subnet routes: 1 yes, 0 no, -1 not running.
const mockHasRoute = jest.fn((_ip: string) => -1);
const mockStorage = new Map<string, string>();
const mockRequested: string[] = [];
const mockSignOut = jest.fn((_dir: string) => {
  mockTunnel.state = 0;
  return 0;
});
const mockStart = jest.fn(() => 0);
const mockTunnel = {state: 0};
jest.mock('@astra/tailnet', () => ({
  hasRoute: (ip: string) => mockHasRoute(ip),
  isAvailable: () => true,
  setTarget: (target: string) => mockSetTarget(target),
  signOut: (dir: string) => mockSignOut(dir),
  start: () => {
    const result = mockStart();
    if (result === 0) mockTunnel.state = 2;
    return result;
  },
  status: () => ({state: mockTunnel.state}),
  stop: () => {
    mockTunnel.state = 0;
    return true;
  },
}));
jest.mock('@amazon-devices/react-native-kepler', () => ({
  AsyncStorage: {
    getItem: async (key: string) => {
      mockRequested.push(key);
      return mockStorage.get(key) ?? null;
    },
    setItem: async (key: string, value: string) => {
      mockStorage.set(key, value);
    },
    multiRemove: async (keys: string[]) => {
      keys.forEach((key) => mockStorage.delete(key));
    },
  },
}));

import {
  isTailnetServer,
  signOutTailnet,
  tailnetNeedsSignIn,
  loadTailnetRoutes,
  onTailnetRoutingChange,
  routeRequestUrl,
  routeServerUrl,
  setTailnetEnabled,
  startTailnetIfEnabled,
  tailnetTarget,
} from '../src/services/tailnet';

const SERVER = 'http://100.100.1.2:8096';

beforeEach(() => {
  mockSetTarget.mockClear();
  mockHasRoute.mockReset();
  mockHasRoute.mockReturnValue(-1);
});

it('recognises only Tailscale addresses', () => {
  expect(tailnetTarget(SERVER)).toBe('100.100.1.2:8096');
  expect(tailnetTarget('http://100.64.0.1')).toBe('100.64.0.1:80');
  expect(tailnetTarget('http://100.63.0.1:8096')).toBeNull();
  expect(tailnetTarget('http://192.168.1.2:8096')).toBeNull();
});

it('leaves addresses alone while Tailscale is off', async () => {
  await setTailnetEnabled(false);
  expect(routeServerUrl(SERVER)).toBe(SERVER);
  expect(mockSetTarget).not.toHaveBeenCalled();
});

it('sends a tailnet server through the tunnel while Tailscale is on', async () => {
  await setTailnetEnabled(true);
  expect(routeServerUrl(`${SERVER}/Items/1?x=2`)).toBe(
    'http://127.0.0.1:18096/Items/1?x=2',
  );
  expect(mockSetTarget).toHaveBeenLastCalledWith('100.100.1.2:8096');
  expect(routeServerUrl('http://192.168.1.2:8096')).toBe(
    'http://192.168.1.2:8096',
  );
});

it('hands the tunnel back to the signed-in server after a one-off check', async () => {
  await setTailnetEnabled(true);
  routeServerUrl(SERVER);
  const probe = routeRequestUrl('http://100.100.9.9:8096/System/Info/Public');
  expect(probe.url).toBe('http://127.0.0.1:18096/System/Info/Public');
  expect(mockSetTarget).toHaveBeenLastCalledWith('100.100.9.9:8096');
  probe.done();
  expect(mockSetTarget).toHaveBeenLastCalledWith('100.100.1.2:8096');
});

describe('LAN addresses at another site, behind a subnet router', () => {
  it('go through the tunnel when a tailnet device routes to them', async () => {
    await setTailnetEnabled(true);
    mockHasRoute.mockReturnValue(1);
    expect(routeServerUrl('http://192.168.60.20:8096')).toBe(
      'http://127.0.0.1:18096',
    );
    expect(mockSetTarget).toHaveBeenLastCalledWith('192.168.60.20:8096');
    expect(isTailnetServer('http://192.168.60.20:8096')).toBe(true);
    // Asked once per tunnel run, then remembered.
    routeServerUrl('http://192.168.60.20:8096');
    expect(mockHasRoute).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    expect(mockStorage.get('astra.tailnet.routedHosts')).toContain(
      '192.168.60.20',
    );
  });

  it('connect directly when no device routes to them', async () => {
    await setTailnetEnabled(true);
    mockHasRoute.mockReturnValue(0);
    expect(routeServerUrl('http://192.168.7.7:8096')).toBe(
      'http://192.168.7.7:8096',
    );
    expect(isTailnetServer('http://192.168.7.7:8096')).toBe(false);
  });

  it('never ask about public addresses', async () => {
    await setTailnetEnabled(true);
    expect(routeServerUrl('http://8.8.8.8:8096')).toBe('http://8.8.8.8:8096');
    expect(mockHasRoute).not.toHaveBeenCalled();
  });

  it('keep their route from an earlier launch while the tunnel starts', async () => {
    mockStorage.set('astra.tailnet.routedHosts', JSON.stringify(['10.9.8.7']));
    await loadTailnetRoutes();
    await setTailnetEnabled(true);
    // -1: the tunnel is not up yet to ask.
    expect(routeServerUrl('http://10.9.8.7:8096')).toBe(
      'http://127.0.0.1:18096',
    );
  });

  it('stay direct while Tailscale is off', async () => {
    await setTailnetEnabled(false);
    mockHasRoute.mockReturnValue(1);
    expect(routeServerUrl('http://192.168.60.20:8096')).toBe(
      'http://192.168.60.20:8096',
    );
    expect(isTailnetServer('http://192.168.60.20:8096')).toBe(false);
  });
});

describe('servers named by their tailnet device name', () => {
  beforeEach(async () => {
    await setTailnetEnabled(true);
  });

  it('send a MagicDNS name through the tunnel, keeping the name', () => {
    expect(routeServerUrl('http://NAS.example-tail.ts.net:8096/web')).toBe(
      'http://127.0.0.1:18096/web',
    );
    expect(mockSetTarget).toHaveBeenLastCalledWith(
      'nas.example-tail.ts.net:8096',
    );
    expect(mockHasRoute).not.toHaveBeenCalled();
  });

  it('send a one-word name through when a tailnet device has it', () => {
    mockHasRoute.mockImplementation((host) => (host === 'media-box' ? 1 : 0));
    expect(tailnetTarget('http://media-box:8096')).toBe('media-box:8096');
    expect(tailnetTarget('http://other-box:8096')).toBeNull();
  });

  it('never ask about ordinary DNS names or this TV', () => {
    expect(tailnetTarget('https://jellyfin.example.com')).toBeNull();
    expect(tailnetTarget('http://localhost:8096')).toBeNull();
    expect(mockHasRoute).not.toHaveBeenCalled();
  });
});

describe('signing in', () => {
  it('is needed before a tailnet-only server connects', async () => {
    await setTailnetEnabled(true);
    mockTunnel.state = 3;
    expect(tailnetNeedsSignIn(SERVER)).toBe(true);
    expect(tailnetNeedsSignIn('http://box.example-tail.ts.net:8096')).toBe(
      true,
    );
    expect(tailnetNeedsSignIn(' 100.100.1.2:8096')).toBe(true);
    expect(tailnetNeedsSignIn('http://192.168.1.2:8096')).toBe(false);
    mockTunnel.state = 2;
    expect(tailnetNeedsSignIn(SERVER)).toBe(false);
  });

  it('signing out forgets learned routes and asks for a new sign-in', async () => {
    await setTailnetEnabled(true);
    mockHasRoute.mockReturnValue(1);
    expect(tailnetTarget('http://192.168.77.4:8096')).not.toBeNull();
    expect(mockStorage.get('astra.tailnet.routedHosts')).toContain(
      '192.168.77.4',
    );

    expect(await signOutTailnet()).toBe(true);
    expect(mockSignOut).toHaveBeenCalledWith('/data/tailnet');
    expect(mockStorage.has('astra.tailnet.routedHosts')).toBe(false);
    expect(mockStorage.has('astra.tailnet.joined')).toBe(false);
    // Started again, so the sign-in code shows.
    expect(mockTunnel.state).toBe(2);

    mockHasRoute.mockReturnValue(-1);
    expect(tailnetTarget('http://192.168.77.4:8096')).toBeNull();
  });
});

it('reads the switch and the learned routes together at launch', async () => {
  mockRequested.length = 0;
  const started = startTailnetIfEnabled();
  // All three are asked for before any has answered.
  expect([...mockRequested].sort()).toEqual([
    'astra.tailnet.enabled',
    'astra.tailnet.joined',
    'astra.tailnet.routedHosts',
  ]);
  await started;
});

it('coalesces shutdown retries and cancels them when disabled', async () => {
  jest.useFakeTimers();
  try {
    await setTailnetEnabled(false);
    mockStart.mockClear().mockReturnValueOnce(-3);
    await setTailnetEnabled(true);
    routeServerUrl(SERVER);
    routeServerUrl(SERVER);
    expect(mockStart).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1000);
    expect(mockStart).toHaveBeenCalledTimes(2);
    expect(mockTunnel.state).toBe(2);
    await setTailnetEnabled(false);
    mockStart.mockReturnValueOnce(-3);
    await setTailnetEnabled(true);
    await setTailnetEnabled(false);
    jest.advanceTimersByTime(5000);
    expect(mockStart).toHaveBeenCalledTimes(3);
    expect(mockTunnel.state).toBe(0);
  } finally {
    jest.useRealTimers();
  }
});

it('ignores an older launch read after the viewer switches routing off', async () => {
  await setTailnetEnabled(true);
  const loading = startTailnetIfEnabled();
  await setTailnetEnabled(false);
  await loading;
  expect(routeServerUrl(SERVER)).toBe(SERVER);
});

it('leaves a tunnel that does not answer alone before asking again', async () => {
  jest.useFakeTimers();
  try {
    await setTailnetEnabled(false);
    await setTailnetEnabled(true);
    mockTunnel.state = 2;
    mockHasRoute.mockClear();
    mockHasRoute.mockReturnValue(-1);
    const url = 'http://192.168.77.5:8096';
    // Every request routes its URL, so each of these used to wait again.
    for (let i = 0; i < 20; i++) {
      routeRequestUrl(`${url}/Items/${i}`).done();
    }
    expect(mockHasRoute).toHaveBeenCalledTimes(1);

    mockHasRoute.mockReturnValue(1);
    jest.advanceTimersByTime(5000);
    expect(tailnetTarget(url)).toBe('192.168.77.5:8096');
    expect(mockHasRoute).toHaveBeenCalledTimes(2);
  } finally {
    jest.useRealTimers();
  }
});

it('tells screens once the tunnel can be asked again', async () => {
  jest.useFakeTimers();
  const changed = jest.fn();
  const remove = onTailnetRoutingChange(changed);
  try {
    mockStorage.set('astra.tailnet.joined', 'true');
    await loadTailnetRoutes();
    await setTailnetEnabled(false);
    await setTailnetEnabled(true);
    mockTunnel.state = 2;
    mockHasRoute.mockReturnValue(-1);
    changed.mockClear();
    expect(tailnetTarget('http://192.168.78.5:8096')).toBeNull();
    jest.advanceTimersByTime(4000);
    expect(changed).not.toHaveBeenCalled();
    jest.advanceTimersByTime(2000);
    expect(changed).toHaveBeenCalledTimes(1);
  } finally {
    remove();
    jest.useRealTimers();
  }
});
