import {metric, validationBuild} from '../telemetry/metrics';
import AsyncStorage from '@amazon-devices/react-native-async-storage__async-storage';
import * as native from '@astra/tailnet';
import type {TailnetStatus} from '@astra/tailnet';
import type {DiscoveredServer} from '../jellyfin/types';

export type {TailnetStatus};

/**
 * Astra's Tailscale runs inside the app, not as a system VPN, so the TV has no
 * route to a 100.x address. While it is on, requests for a server on the
 * tailnet go to this loopback port instead, and the tunnel carries them on to
 * the server's real tailnet address.
 */
export const TAILNET_LISTEN_PORT = 18096;
export const TAILNET_LOCAL_ADDRESS = `http://127.0.0.1:${TAILNET_LISTEN_PORT}`;
export const TAILNET_DEVICE_NAME = 'astra-tv';
const STATE_DIR = '/data/tailnet';
const ENABLED_KEY = 'astra.tailnet.enabled';

/** Whether this build can use Tailscale at all. */
export const tailnetAvailable = (): boolean => native.isAvailable();

// The switch, kept in memory so URLs can be routed without waiting on storage.
let enabled = true;
const listeners = new Set<() => void>();

/** Called whenever routing may have changed (Tailscale turned on or off). */
export const onTailnetRoutingChange = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const setEnabledInMemory = (value: boolean) => {
  if (enabled === value) {
    return;
  }
  enabled = value;
  listeners.forEach((listener) => listener());
};

export const isTailnetRouting = (): boolean => enabled && tailnetAvailable();

/** On unless the viewer turned it off: servers decide whether they use it. */
export const getTailnetEnabled = async (): Promise<boolean> => {
  try {
    return (await AsyncStorage.getItem(ENABLED_KEY)) !== 'false';
  } catch {
    return true;
  }
};

let restartTimer: ReturnType<typeof setTimeout> | null = null;
let lookupTimer: ReturnType<typeof setInterval> | null = null;
let switchRevision = 0;

const cancelPendingStart = () => {
  if (restartTimer !== null) clearTimeout(restartTimer);
  if (lookupTimer !== null) clearInterval(lookupTimer);
  restartTimer = null;
  lookupTimer = null;
};

const startNative = () => {
  if (restartTimer !== null) return;
  answered.clear();
  askAgainAt = 0;
  const result = native.start({
    stateDir: STATE_DIR,
    server: '',
    listenPort: TAILNET_LISTEN_PORT,
    hostname: TAILNET_DEVICE_NAME,
  });
  if (validationBuild) metric('tailnet.start', {result});
  if (result === -3) {
    // The last run is still shutting down: try again once it has.
    restartTimer = setTimeout(() => {
      restartTimer = null;
      if (enabled) ensureStarted();
    }, 1000);
  }
};

/** Turns Tailscale on or off and remembers the choice for the next launch. */
export const setTailnetEnabled = async (value: boolean): Promise<void> => {
  switchRevision++;
  if (value) {
    startNative();
  } else {
    cancelPendingStart();
    native.stop();
    metric('tailnet.stop');
  }
  setEnabledInMemory(value);
  try {
    await AsyncStorage.setItem(ENABLED_KEY, value ? 'true' : 'false');
  } catch {
    // The tunnel still follows the switch for this session.
  }
};

/**
 * Loads the switch at launch. The tunnel itself starts only when a server on
 * the tailnet is used, so viewers who never use one never join.
 */
export const startTailnetIfEnabled = async (): Promise<void> => {
  const revision = switchRevision;
  const available = tailnetAvailable();
  // Read together rather than one after another: this runs at launch.
  const [, switchedOn] = await Promise.all([
    loadTailnetRoutes(),
    available ? getTailnetEnabled() : false,
  ]);
  if (revision !== switchRevision) return;
  const value = available && switchedOn;
  if (!value) {
    cancelPendingStart();
    native.stop();
    metric('tailnet.stop');
  }
  setEnabledInMemory(value);
};

/** Start the tunnel if it is not already running or joining. */
const ensureStarted = () => {
  const state = native.status()?.state ?? 0;
  if (state === 0 || state === -1) {
    startNative();
  }
};

/**
 * Turn Tailscale on and start joining, so a sign-in code shows if this TV is
 * not signed in yet. Used where the viewer asks to connect.
 */
export const connectTailnet = async (): Promise<void> => {
  if (!tailnetAvailable()) {
    return;
  }
  if (!(await getTailnetEnabled()) || !enabled) {
    await setTailnetEnabled(true);
    return;
  }
  ensureStarted();
};

let reportedState: number | undefined;
export const tailnetStatus = (): TailnetStatus | null => {
  const status = native.status();
  if (validationBuild && reportedState !== status?.state) {
    reportedState = status?.state;
    metric('tailnet.state', {state: reportedState});
  }
  if (status?.state === 2) {
    rememberJoined();
  }
  return status;
};

const ROUTED_KEY = 'astra.tailnet.routedHosts';
const JOINED_KEY = 'astra.tailnet.joined';

// LAN addresses at other sites that a tailnet device has a subnet route to,
// and device names on the tailnet. Saved, so a server keeps going through
// Tailscale on the next launch before the tunnel is up to be asked again.
const routedHosts = new Set<string>();
// What the running tunnel answered, so each address is asked once per run.
const answered = new Map<string, boolean>();
// Whether this TV has joined a tailnet before, so starting the tunnel to look
// up a LAN address cannot pop up a sign-in for someone who never used it.
let joined = false;
// Asking the tunnel holds up the app for a moment when it is too busy to
// answer, so after an unanswered question it is left alone for a while.
const UNANSWERED_PAUSE_MS = 5000;
let askAgainAt = 0;

const saveRouted = () => {
  AsyncStorage.setItem(ROUTED_KEY, JSON.stringify([...routedHosts])).catch(
    () => undefined,
  );
};

const rememberJoined = () => {
  if (!joined) {
    joined = true;
    AsyncStorage.setItem(JOINED_KEY, 'true').catch(() => undefined);
  }
};

/** Load what earlier sessions learned about routes. Called at launch. */
export const loadTailnetRoutes = async (): Promise<void> => {
  try {
    const [hosts, wasJoined] = await Promise.all([
      AsyncStorage.getItem(ROUTED_KEY),
      AsyncStorage.getItem(JOINED_KEY),
    ]);
    const parsed: unknown = hosts ? JSON.parse(hosts) : [];
    if (Array.isArray(parsed)) {
      parsed
        .filter((host): host is string => typeof host === 'string')
        .forEach((host) => routedHosts.add(host));
    }
    joined = joined || wasJoined === 'true';
  } catch {
    // Routes are learned again once the tunnel is up.
  }
};

const URL_HOST =
  /^(https?):\/\/([a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.?)(?::(\d+))?(?=[/?#]|$)(\/[^?#]*)?/i;

const IPV4 = /^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/;

// MagicDNS names: always a device on the viewer's tailnet.
const isMagicDnsName = (host: string) => /\.ts\.net$/i.test(host);

const octets = (ip: string) => ip.split('.').map(Number);

// Tailscale gives devices addresses in 100.64.0.0/10.
const isTailnetIp = (ip: string) => {
  const [a, b] = octets(ip);
  return a === 100 && b >= 64 && b <= 127;
};

// Only private LAN ranges can be another site's network behind a subnet router.
const isPrivateIp = (ip: string) => {
  const [a, b] = octets(ip);
  return (
    a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
  );
};

/**
 * Start the tunnel to answer route lookups, then tell listeners once it is up,
 * so screens built with a direct address can switch over.
 */
const startForLookup = () => {
  ensureStarted();
  if (lookupTimer !== null) {
    return;
  }
  let tries = 0;
  lookupTimer = setInterval(() => {
    tries += 1;
    const state = native.status()?.state ?? 0;
    // Up, but it did not answer the last question: wait before asking again.
    if (state === 2 && Date.now() < askAgainAt && tries <= 60) {
      return;
    }
    if (state === 2 || state === -1 || state === 3 || tries > 60) {
      if (lookupTimer !== null) clearInterval(lookupTimer);
      lookupTimer = null;
      if (state === 2) {
        rememberJoined();
        listeners.forEach((listener) => listener());
      }
    }
  }, 1000);
};

/**
 * Whether `host` goes through the tunnel, asking the tunnel when it is up:
 * a tailnet (100.x) address or MagicDNS name always does; a LAN address does
 * when a tailnet device has a subnet route to it; a one-word name does when a
 * tailnet device has that name.
 */
const routesThroughTunnel = (host: string): boolean => {
  if (IPV4.test(host)) {
    if (isTailnetIp(host)) {
      return true;
    }
    if (!isPrivateIp(host)) {
      return false;
    }
    return askTunnel(host);
  }
  if (isMagicDnsName(host)) {
    return true;
  }
  // Other names with dots are ordinary DNS names, and "localhost" is this TV.
  if (host.includes('.') || host === 'localhost') {
    return false;
  }
  return askTunnel(host);
};

/** Ask the tunnel whether it reaches `ip` (an address or device name). */
const askTunnel = (ip: string): boolean => {
  const known = answered.get(ip);
  if (known !== undefined) {
    return known;
  }
  const answer = Date.now() < askAgainAt ? -1 : native.hasRoute(ip);
  if (
    answer === -1 &&
    Date.now() >= askAgainAt &&
    native.status()?.state === 2
  ) {
    askAgainAt = Date.now() + UNANSWERED_PAUSE_MS;
  }
  if (answer === 0 || answer === 1) {
    answered.set(ip, answer === 1);
  }
  if (answer === 1) {
    if (!routedHosts.has(ip)) {
      routedHosts.add(ip);
      saveRouted();
    }
    return true;
  }
  if (answer === 0) {
    if (routedHosts.delete(ip)) {
      saveRouted();
    }
    return false;
  }
  // The tunnel is not up to ask, or too busy to answer. Trust what it said before, and start it if
  // this TV has used Tailscale, so the next lookup gets an answer.
  if (routedHosts.has(ip)) {
    return true;
  }
  if (joined) {
    startForLookup();
  }
  return false;
};

const urlHost = (url: string) => {
  const match = URL_HOST.exec(url.trim());
  return match ? match[2].toLowerCase().replace(/\.$/, '') : null;
};

/**
 * The server's "host:port" when `url` goes through the tunnel, else null. The
 * host is an address or a tailnet device name.
 */
export const tailnetTarget = (url: string): string | null => {
  const match = URL_HOST.exec(url.trim());
  const host = urlHost(url);
  if (!match || !host || !routesThroughTunnel(host)) {
    return null;
  }
  const port = match[3] ?? (match[1].toLowerCase() === 'https' ? '443' : '80');
  return `${host}:${port}`;
};

// The signed-in server's tailnet address. A one-off check of another address
// (adding a server, changing one) borrows the tunnel and then hands it back.
let activeTarget: string | null = null;

const rewrite = (url: string): {target: string; routed: string} | null => {
  if (!isTailnetRouting()) {
    return null;
  }
  const trimmed = url.trim();
  const match = URL_HOST.exec(trimmed);
  const target = tailnetTarget(trimmed);
  if (!match || !target) {
    return null;
  }
  ensureStarted();
  const rest = trimmed.slice(match[0].length - (match[4] ?? '').length);
  return {target, routed: TAILNET_LOCAL_ADDRESS + rest};
};

/**
 * The base URL for the signed-in server. A tailnet server's URL becomes the
 * loopback port while Tailscale is on, and the tunnel is pointed at it.
 * Everything else is returned unchanged.
 */
export const routeServerUrl = (url: string): string => {
  const r = rewrite(url);
  if (!r || native.setTarget(r.target) !== 0) {
    return url;
  }
  activeTarget = r.target;
  return r.routed;
};

/**
 * Route one request, such as probing a server that is not the signed-in one.
 * Call `done` when it finishes so the tunnel goes back to the active server.
 */
export const routeRequestUrl = (
  url: string,
): {url: string; done: () => void} => {
  const r = rewrite(url);
  if (!r || native.setTarget(r.target) !== 0) {
    return {url, done: () => undefined};
  }
  const borrowed = r.target !== activeTarget;
  return {
    url: r.routed,
    done: () => {
      if (borrowed && activeTarget) {
        native.setTarget(activeTarget);
      }
    },
  };
};

/**
 * Whether this server goes through Tailscale: a tailnet (100.x) address, or a
 * LAN address that a tailnet device has a subnet route to.
 */
export const isTailnetServer = (url: string): boolean =>
  isTailnetRouting() && tailnetTarget(url) !== null;

/**
 * Whether connecting to `url` must wait for this TV to sign in to Tailscale:
 * it is a tailnet address or name, and the tunnel is not connected yet.
 */
export const tailnetNeedsSignIn = (url: string): boolean => {
  // Typed addresses often leave out the scheme.
  const trimmed = url.trim();
  const host = urlHost(
    /^[a-z]+:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`,
  );
  if (!host || !tailnetAvailable()) {
    return false;
  }
  const tailnetOnly =
    (IPV4.test(host) && isTailnetIp(host)) || isMagicDnsName(host);
  return tailnetOnly && (!isTailnetRouting() || native.status()?.state !== 2);
};

/**
 * Sign this TV out of its tailnet and forget what it learned there. When
 * Tailscale stays on, it starts again so a new sign-in code shows.
 */
export const signOutTailnet = async (): Promise<boolean> => {
  cancelPendingStart();
  const ok = native.signOut(STATE_DIR) === 0;
  routedHosts.clear();
  answered.clear();
  joined = false;
  activeTarget = null;
  try {
    await AsyncStorage.multiRemove([ROUTED_KEY, JOINED_KEY]);
  } catch {
    // Learned again on the next sign-in.
  }
  listeners.forEach((listener) => listener());
  if (enabled) {
    startNative();
  }
  return ok;
};

// Jellyfin's default HTTP port, where a search on the tailnet looks.
const JELLYFIN_PORT = 8096;
// How often a running search is checked, and how long past its own time
// limit it is waited for.
const SEARCH_POLL_MS = 250;
const SEARCH_GRACE_MS = 1000;

const parseFound = (raw: string): DiscoveredServer[] => {
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    return [];
  }
  return parsed.flatMap((item: unknown): DiscoveredServer[] => {
    if (typeof item !== 'object' || item === null) {
      return [];
    }
    const {address, id, name} = item as Record<string, unknown>;
    if (typeof address !== 'string' || !address) {
      return [];
    }
    if (typeof id !== 'string' || !id) {
      return [];
    }
    return [
      {
        id,
        name: typeof name === 'string' && name ? name : address,
        address,
        via: 'tailnet',
      },
    ];
  });
};

/**
 * Jellyfin servers on the viewer's other tailnet devices, found by asking
 * each one on Jellyfin's default port. The tunnel searches in the background
 * and is checked every 250 ms, so the app stays responsive. Empty when the
 * tunnel is not running, the search does not finish in time, or anything goes
 * wrong.
 */
export const findTailnetServers = async (
  timeoutMs = 4000,
  active: () => boolean = () => true,
): Promise<DiscoveredServer[]> => {
  if (native.status()?.state !== 2) {
    return [];
  }
  try {
    const started = native.startServerSearch(JELLYFIN_PORT, timeoutMs);
    // -2: a search is already running; its result answers this call too.
    if (started !== 0 && started !== -2) {
      return [];
    }
  } catch {
    return [];
  }
  const polls = Math.ceil((timeoutMs + SEARCH_GRACE_MS) / SEARCH_POLL_MS);
  return new Promise((resolve) => {
    let tries = 0;
    const poll = () => {
      // The tunnel owns its bounded search. Stop polling as soon as the
      // screen goes away or starts another scan.
      if (!active()) {
        resolve([]);
        return;
      }
      tries += 1;
      try {
        const raw = native.serverSearchResult();
        if (raw) {
          resolve(parseFound(raw));
          return;
        }
      } catch {
        resolve([]);
        return;
      }
      if (tries >= polls) {
        resolve([]);
        return;
      }
      setTimeout(poll, SEARCH_POLL_MS);
    };
    setTimeout(poll, SEARCH_POLL_MS);
  });
};

/**
 * One list of found servers: local ones first, then tailnet ones. A server
 * found both ways (same id) is listed once, by its local address.
 */
export const mergeDiscovered = (
  lan: DiscoveredServer[],
  tailnet: DiscoveredServer[],
): DiscoveredServer[] => {
  const seen = new Set<string>();
  return [...lan, ...tailnet].filter((server) => {
    if (seen.has(server.id)) {
      return false;
    }
    seen.add(server.id);
    return true;
  });
};
