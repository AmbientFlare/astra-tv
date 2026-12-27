/**
 * The real work behind the onboarding effects: discovery, sign-in, Quick
 * Connect, Tailscale and saving every answer. Plain async functions over the
 * app's existing services, so the screen only decides when to run them and
 * whether their result still matters (each takes an `alive` check that turns
 * false once the page changes or the screen unmounts).
 *
 * The connect, sign-in, Quick Connect and profile rules are carried over from
 * the old setup wizard, and the capability writes from the old capability
 * interview, both replaced by this screen.
 */
import {
  authenticate,
  authenticateWithQuickConnect,
  connect,
  discoverServers,
  getLibraries,
  initiateQuickConnect,
  isQuickConnectEnabled,
  pollQuickConnect,
} from '../../services/jellyfin';
import type {
  DiscoveredServer,
  JellyfinAuthResult,
  JellyfinServerInfo,
} from '../../services/jellyfin';
import {getLocalSubnetPrefixes} from '../../services/network';
import {cleartextMediaMessage, isCleartextUrl} from '../../services/serverUrl';
import {markOnboardingDone} from '../../services/onboarding';
import {
  getServerCapabilities,
  serverCapabilityKey,
  updateServerCapabilities,
} from '../../services/serverCapabilities';
import type {ServerCapabilities} from '../../services/serverCapabilities';
import {
  DEFAULT_APPEARANCE,
  getUserPreferences,
  homeRowHiddenFor,
  musicLast,
  readPlaybackPreferences,
  updateUserPreferences,
  upsertServerProfile,
  withHomeLibraries,
  writePlaybackPreferences,
} from '../../services/storage';
import type {
  PlaybackPreferences,
  ServerProfile,
  UserPreferences,
} from '../../services/storage';
import {
  connectTailnet,
  findTailnetServers,
  mergeDiscovered,
  tailnetAvailable,
  tailnetNeedsSignIn,
  tailnetStatus,
} from '../../services/tailnet';
import type {TailnetStatus} from '../../services/tailnet';
import {
  countUsage,
  setupFailKind,
} from '../../services/telemetry/playbackStats';
import {trace} from '../../services/logging/trace';
import {t} from '../../i18n';
import {applyAccent} from '../../theme';
import {soundSeed} from './flow';
import type {OnboardingLibrary, OnboardingState} from './flow';

export const QUICK_CONNECT_POLL_MS = 3000;
export const TAILNET_POLL_MS = 1500;

export type Alive = () => boolean;

const message = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;

/** What the pages are seeded with, read from the stores Settings uses. */
export interface OnboardingStores {
  prefs: UserPreferences;
  playback: PlaybackPreferences;
  capabilities: ServerCapabilities;
}

export const loadStores = async (
  serverUrl: string | undefined,
): Promise<OnboardingStores> => {
  // Read one after another: the playback read may migrate from user prefs.
  const prefs = await getUserPreferences();
  const playback = await readPlaybackPreferences();
  const capabilities = await getServerCapabilities(
    serverUrl ? serverCapabilityKey(serverUrl) : '',
  );
  return {prefs, playback, capabilities};
};

/** A playback-measured answer: kept unless the viewer changes it. */
export const isMeasured = (c: ServerCapabilities) =>
  c.videoTranscode === 'unable' || c.videoTranscodeSource === 'detected';

/** The video card page's "Astra found…" line, or undefined. */
export const videoCardNote = (
  c: ServerCapabilities,
  serverName: string,
): string | undefined => {
  if (!isMeasured(c)) return undefined;
  return c.videoTranscode === 'unable'
    ? t('onboarding.videoCardMeasured', {name: serverName})
    : t('onboarding.videoCardMeasuredWorks', {name: serverName});
};

/**
 * Searches the TV's own network and, when this TV is on a tailnet, the
 * tailnet. Each list is reported as it arrives, merged with the other.
 */
export const scanServers = async (
  alive: Alive,
  onFound: (servers: DiscoveredServer[]) => void,
): Promise<void> => {
  let lan: DiscoveredServer[] = [];
  let tailnet: DiscoveredServer[] = [];
  const report = () => {
    if (alive()) onFound(mergeDiscovered(lan, tailnet));
  };
  const joined = tailnetAvailable() && tailnetStatus()?.state === 2;
  await Promise.all([
    (async () => {
      lan = (
        await discoverServers({
          subnetPrefixes: await getLocalSubnetPrefixes(),
          timeoutMs: 180,
        })
      ).map((server) => ({...server, via: server.via ?? 'lan'}));
      report();
    })(),
    joined
      ? findTailnetServers(undefined, alive).then((found) => {
          tailnet = found;
          report();
        })
      : Promise.resolve(),
  ]);
};

/**
 * Saved profiles as server-page entries, listed first (automatic sign-in off,
 * or adding a server). Each user on a server is its own entry.
 */
export const savedEntries = (profiles: ServerProfile[]): DiscoveredServer[] =>
  [...profiles]
    .sort((a, b) => b.lastUsed - a.lastUsed)
    .map((profile) => ({
      id: profile.id,
      name: profile.username
        ? `${profile.name} · ${profile.username}`
        : profile.name,
      address: profile.serverUrl,
      via: 'saved' as const,
    }));

/** Saved entries first; a found server that is one of them is left out. */
export const withSaved = (
  saved: DiscoveredServer[],
  found: DiscoveredServer[],
): DiscoveredServer[] => {
  const addresses = new Set(saved.map((s) => serverCapabilityKey(s.address)));
  return [
    ...saved,
    ...found.filter(
      (server) =>
        !addresses.has(serverCapabilityKey(server.address)) &&
        !saved.some((s) => s.id.startsWith(`${server.id}:`)),
    ),
  ];
};

/**
 * Picks a saved profile the way the profile switcher always has: one that
 * still holds its sign-in is used as it is, marked as just used. Its
 * capability record is local, so no network is needed. A signed-out one
 * returns null and goes through sign-in.
 */
export const reuseSavedProfile = async (
  profile: ServerProfile,
): Promise<{
  profile: ServerProfile;
  capabilities: ServerCapabilities;
} | null> => {
  if (!profile.accessToken) return null;
  const next = {...profile, lastUsed: Date.now()};
  await upsertServerProfile(next);
  const capabilities = await getServerCapabilities(
    serverCapabilityKey(next.serverUrl),
  );
  return {profile: next, capabilities};
};

/** The http:// caution the old setup wizard showed, or undefined. */
export const cleartextWarning = (url: string | undefined) =>
  isCleartextUrl(url) ? cleartextMediaMessage() : undefined;

export const discoveryError = (error: unknown) =>
  message(error, t('setup.discoveryFailed'));

export interface Connected {
  info: JellyfinServerInfo;
  quickConnectEnabled: boolean;
  capabilities: ServerCapabilities;
}

/**
 * Reaches the server. A server only reachable over Tailscale cannot answer
 * until this TV is on the tailnet, so that starts joining and asks the viewer
 * to sign in first.
 */
export const connectServer = async (url: string): Promise<Connected> => {
  if (tailnetNeedsSignIn(url)) {
    await connectTailnet().catch(() => undefined);
    throw new Error(t('onboarding.tailnetSignInFirst'));
  }
  try {
    const info = await connect(url);
    const [quickConnectEnabled, capabilities] = await Promise.all([
      isQuickConnectEnabled(info.baseUrl),
      getServerCapabilities(serverCapabilityKey(info.baseUrl)),
    ]);
    return {info, quickConnectEnabled, capabilities};
  } catch (error) {
    const kind = setupFailKind(error);
    trace('setup.connectFailed', kind);
    countUsage(`setup.fail.connect.${kind}`);
    throw new Error(message(error, t('setup.unreachable')));
  }
};

/** Saves the signed-in user as its own profile, as the old wizard did. */
export const saveProfile = async (
  authResult: JellyfinAuthResult,
  info: JellyfinServerInfo,
  username: string,
): Promise<ServerProfile> => {
  // Persist the URL that actually answered during connect(), not the raw
  // input: the scheme may have been resolved from http to https.
  const profile: ServerProfile = {
    // Server id + user id, so each user on a server is its own profile and
    // adding a second user doesn't overwrite the first.
    id: `${info.id || info.baseUrl}:${authResult.userId}`,
    name: info.name,
    serverUrl: info.baseUrl,
    serverType: 'jellyfin',
    username: authResult.username ?? username.trim(),
    userId: authResult.userId,
    accessToken: authResult.accessToken,
    lastUsed: Date.now(),
  };
  await upsertServerProfile(profile);
  countUsage('setup.connected');
  return profile;
};

export const signInWithPassword = async (
  info: JellyfinServerInfo,
  username: string,
  password: string,
  alive: Alive = () => true,
): Promise<ServerProfile | null> => {
  try {
    const authResult = await authenticate(info.baseUrl, username, password);
    // Authentication can finish after Back or unmount. Do not persist a
    // profile for a sign-in the viewer has already cancelled.
    if (!alive()) return null;
    return await saveProfile(authResult, info, username);
  } catch (error) {
    countUsage(`setup.fail.signIn.${setupFailKind(error)}`);
    throw new Error(message(error, t('setup.signInFailed')));
  }
};

export const startQuickConnect = async (
  info: JellyfinServerInfo,
): Promise<{code: string; secret: string}> => {
  try {
    return await initiateQuickConnect(info.baseUrl);
  } catch (error) {
    countUsage(`setup.fail.quickConnect.${setupFailKind(error)}`);
    throw new Error(message(error, t('setup.quickConnectStartFailed')));
  }
};

/**
 * Waits for the code to be approved, every 3 s. Three failed checks in a row
 * mean the code expired or the server is gone. Returns a stop function.
 */
export const pollQuickConnectApproval = (
  info: JellyfinServerInfo,
  secret: string,
  alive: Alive,
  on: {
    approving: () => void;
    signedIn: (profile: ServerProfile) => void;
    failed: (error: string) => void;
  },
): (() => void) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  let pollErrors = 0;
  const active = () => !stopped && alive();
  const schedule = () => {
    if (active()) timer = setTimeout(check, QUICK_CONNECT_POLL_MS);
  };
  const check = async () => {
    if (!active()) return;
    let approved = false;
    try {
      approved = await pollQuickConnect(info.baseUrl, secret);
      pollErrors = 0;
    } catch {
      pollErrors += 1;
      if (pollErrors < 3) schedule();
      else if (active()) on.failed(t('setup.quickConnectExpired'));
      return;
    }
    if (!approved || !active()) {
      schedule();
      return;
    }
    on.approving();
    try {
      const authResult = await authenticateWithQuickConnect(
        info.baseUrl,
        secret,
      );
      // Approval may land after the page has been cancelled. Avoid saving a
      // profile unless this Quick Connect flow still owns the page.
      if (!active()) return;
      const profile = await saveProfile(authResult, info, '');
      if (active()) on.signedIn(profile);
    } catch (error) {
      countUsage(`setup.fail.quickConnect.${setupFailKind(error)}`);
      if (active()) on.failed(message(error, t('setup.quickConnectFailed')));
    }
  };
  schedule();
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
  };
};

/**
 * Turns Tailscale on and follows the join: the approval link while it waits,
 * `joined` once this TV is on the tailnet. Returns a stop function.
 */
export const joinTailnet = (
  alive: Alive,
  on: {
    status: (status: TailnetStatus | null) => void;
    joined: () => void;
    failed: (error: string) => void;
  },
): (() => void) => {
  let timer: ReturnType<typeof setInterval> | undefined;
  let stopped = false;
  const stop = () => {
    stopped = true;
    if (timer) clearInterval(timer);
  };
  const check = () => {
    if (stopped || !alive()) return stop();
    const status = tailnetStatus();
    if (status?.state === 2) {
      stop();
      on.joined();
    } else if (status?.state === -1) {
      stop();
      on.failed(t('tailscale.failed', {error: status.error}));
    } else {
      on.status(status);
    }
  };
  connectTailnet()
    .catch(() => undefined)
    .then(() => {
      if (stopped) return;
      check();
      if (!stopped) timer = setInterval(check, TAILNET_POLL_MS);
    });
  return stop;
};

export const loadLibraries = async (
  profile: Pick<ServerProfile, 'serverUrl' | 'accessToken' | 'userId'>,
): Promise<OnboardingLibrary[]> =>
  (
    await getLibraries(profile.serverUrl, profile.accessToken, profile.userId)
  ).map(({id, name, type}) => ({id, name, type: type ?? ''}));

/** The library ids this server already leaves out of Home. */
export const hiddenLibrariesFor = (
  prefs: UserPreferences,
  serverUrl: string,
) => [...homeRowHiddenFor(prefs, serverCapabilityKey(serverUrl))];

export interface FinishInput {
  state: OnboardingState;
  /** The server the answers belong to; '' when none was signed in. */
  serverUrl: string;
  /** What the server's capability record held before these pages. */
  capabilities: ServerCapabilities;
  /** The playback preferences as they were before these pages. */
  playbackBefore: PlaybackPreferences;
  /** Whether the video card, sound and libraries pages were shown. */
  serverAnswered: boolean;
  /**
   * Whether the libraries page loaded this server's libraries. Until it has,
   * `homeHiddenLibraries` is not the server's list and is never written.
   */
  librariesLoaded: boolean;
}

const personal = (flow: OnboardingState['flow']) =>
  flow === 'fresh' || flow === 'questions';

/** Home's rows are still in the shipped order: nobody has arranged them. */
const defaultRowOrder = (rows: UserPreferences['homeRows']) =>
  rows.length === DEFAULT_APPEARANCE.homeRows.length &&
  rows.every(({id, visible}, i) => {
    const shipped = DEFAULT_APPEARANCE.homeRows[i];
    return id === shipped.id && visible === shipped.visible;
  });

/**
 * Writes every answer once, to the stores Settings reads, then sets the
 * onboarding marker (`fresh` and `questions` only). Playback first:
 * its first read migrates from user prefs when it has never been written.
 */
export const finishOnboarding = async ({
  state: s,
  serverUrl,
  capabilities,
  playbackBefore,
  serverAnswered,
  librariesLoaded,
}: FinishInput): Promise<void> => {
  const key = serverUrl ? serverCapabilityKey(serverUrl) : '';
  const asksPersonal = personal(s.flow);
  // A server on defaults confirmed as shown keeps following the viewer's own
  // playback setting (which may be 7.1, a value the page cannot offer), as
  // applyServerCapabilities does for a server nobody answered for.
  const soundKept =
    capabilities.maxAudioChannelsSource === 'default' &&
    s.maxAudioChannels === soundSeed(capabilities, playbackBefore);

  const playback: Partial<PlaybackPreferences> = {};
  if (asksPersonal) playback.preferredAudioLanguage = s.audioLanguage;
  // Applied to the live profile as well as kept against the server.
  if (serverAnswered && !soundKept) {
    playback.maxAudioChannels = s.maxAudioChannels;
  }
  if (Object.keys(playback).length > 0) {
    await writePlaybackPreferences(playback);
  }

  if (asksPersonal || (serverAnswered && key)) {
    const prefs = await getUserPreferences();
    const patch: Partial<UserPreferences> = {};
    if (asksPersonal) {
      Object.assign(patch, {
        subtitleMode: s.subtitleMode,
        subtitleSize: s.subtitleSize,
        subtitleColor: s.subtitleColor,
        subtitleAppearance: s.subtitleAppearance,
        accentColor: s.accentColor,
        nextEpisodeAutoplay: s.nextEpisodeAutoplay,
        skipIntroCredits: s.skipIntroCredits,
      });
    }
    if (serverAnswered && key) {
      if (librariesLoaded) {
        Object.assign(
          patch,
          withHomeLibraries(prefs, key, s.homeHiddenLibraries),
        );
      }
      // A starting order only, for a fresh install whose Home is set up
      // here: an order someone already arranged (Settings) is kept, even
      // when a former user's launch counts as fresh.
      if (s.flow === 'fresh' && defaultRowOrder(prefs.homeRows)) {
        patch.homeRows = musicLast(
          prefs.homeRows,
          s.libraries
            .filter((l) => l.type.toLowerCase() === 'music')
            .map((l) => l.id),
        );
      }
    }
    await updateUserPreferences(patch);
    if (asksPersonal) applyAccent(s.accentColor);
  }

  if (serverAnswered && key) {
    // Confirming a measured answer keeps it; anything else is the viewer's.
    const preselected =
      capabilities.videoTranscode === 'hardware' ? 'hardware' : 'cpu';
    const keepMeasured =
      isMeasured(capabilities) && s.videoTranscode === preselected;
    await updateServerCapabilities(key, {
      ...(keepMeasured
        ? {}
        : {videoTranscode: s.videoTranscode, videoTranscodeSource: 'stated'}),
      ...(soundKept
        ? {}
        : {
            maxAudioChannels: s.maxAudioChannels,
            maxAudioChannelsSource: 'stated',
          }),
      serverSetupDone: true,
      interviewCompleted: true,
    });
  }

  // Only the flows that ask the personal questions set the marker; after
  // the others the app decides again, so an upgrader still gets them.
  if (asksPersonal) await markOnboardingDone();
};
