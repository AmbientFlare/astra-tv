import type {KeplerTurboModule} from '@amazon-devices/keplerscript-turbomodule-api';
import {TurboModuleRegistry} from '@amazon-devices/keplerscript-turbomodule-api';

interface AstraTailnetModule extends KeplerTurboModule {
  start: (
    stateDir: string,
    authKey: string,
    server: string,
    hostname: string,
    listenPort: number,
  ) => number;
  status: () => string;
  setTarget: (server: string) => number;
  hasRoute: (host: string) => number;
  signOut: (stateDir: string) => number;
  startServerSearch: (port: number, timeoutMs: number) => number;
  serverSearchResult: () => string;
  stop: () => boolean;
}

const nativeModule =
  TurboModuleRegistry.get<AstraTailnetModule>('AstraTailnet');

/** 0 stopped, 1 starting, 2 running, 3 waiting for sign-in approval, -1 failed. */
export type TailnetState = 0 | 1 | 2 | 3 | -1;

export interface TailnetStatus {
  state: TailnetState;
  /** Link the user opens to approve this device, while state is 3. */
  authUrl: string;
  error: string;
  /** This device's tailnet IPv4 address once running. */
  ip: string;
  startMs: number;
  open: number;
  total: number;
  failed: number;
  down: number;
  up: number;
}

export const isAvailable = (): boolean => nativeModule != null;

/**
 * Joins the tailnet and serves 127.0.0.1:listenPort, forwarding to `server`
 * (tailnet "ip:port"), or to whatever `setTarget` names later when empty.
 * Returns 0 when started, -1 on bad arguments or no native module, -2 if already running.
 */
export const start = (options: {
  stateDir: string;
  server: string;
  listenPort: number;
  hostname?: string;
  authKey?: string;
}): number => {
  try {
    return (
      nativeModule?.start(
        options.stateDir,
        options.authKey ?? '',
        options.server,
        options.hostname ?? '',
        options.listenPort,
      ) ?? -1
    );
  } catch {
    return -1;
  }
};

export const status = (): TailnetStatus | null => {
  try {
    const raw = nativeModule?.status();
    return raw ? (JSON.parse(raw) as TailnetStatus) : null;
  } catch {
    return null;
  }
};

/**
 * Send new connections to `server`: "ip:port", or "name:port" for a device on
 * the tailnet. Returns 0, or -1.
 */
export const setTarget = (server: string): number => {
  try {
    return nativeModule?.setTarget(server) ?? -1;
  } catch {
    return -1;
  }
};

export const stop = (): boolean => {
  try {
    return nativeModule?.stop() ?? false;
  } catch {
    return false;
  }
};

/**
 * For an IP, 1 if a device on the tailnet has an approved subnet route to it;
 * for a name, 1 if a device on the tailnet has that name. 0 if not, -1 when the
 * tunnel is not running, is too busy to answer, or is not in this build.
 */
export const hasRoute = (host: string): number => {
  try {
    return nativeModule?.hasRoute(host) ?? -1;
  } catch {
    return -1;
  }
};

/**
 * Stop the tunnel and delete this TV's saved Tailscale identity, so the next
 * start asks for a new sign-in. Returns 0, or -1.
 */
export const signOut = (stateDir: string): number => {
  try {
    return nativeModule?.signOut(stateDir) ?? -1;
  } catch {
    return -1;
  }
};

/**
 * Start asking every device on the tailnet for a Jellyfin server on `port`, in
 * the background, for at most `timeoutMs`. Returns 0 when started, -1 when the
 * tunnel is not running (or this build has no tunnel), -2 if a search is
 * already running.
 */
export const startServerSearch = (port: number, timeoutMs: number): number => {
  try {
    return nativeModule?.startServerSearch(port, timeoutMs) ?? -1;
  } catch {
    return -1;
  }
};

/**
 * The last search's result as JSON, `[{"address":"http://ip:port","id":"…",
 * "name":"…"}]`, or '' while it is still running (or none was started).
 */
export const serverSearchResult = (): string => {
  try {
    return nativeModule?.serverSearchResult() ?? '';
  } catch {
    return '';
  }
};
