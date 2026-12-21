import AsyncStorage from '@amazon-devices/react-native-async-storage__async-storage';

import type {SeriesTrackPick} from '../jellyfin/types';
import {normalizeServerUrl} from '../serverUrl';
import {
  AppearancePrefs,
  DEFAULT_APPEARANCE,
  migrateAppearance,
} from './appearance';

export * from './appearance';
export * from './homeLibraries';

export type ServerType = 'jellyfin' | 'emby';

export interface ServerProfile {
  id: string;
  name: string;
  serverUrl: string;
  serverType: ServerType;
  username?: string;
  userId: string;
  accessToken: string;
  lastUsed: number;
}

interface ServerProfilesConfig {
  version: 1;
  servers: ServerProfile[];
}

interface AppStateConfig {
  /**
   * Id of the most recent one-time developer notice the user dismissed. Empty
   * until one is acknowledged. Comparing against the current notice id means a
   * later notice shows again without needing another flag.
   */
  acknowledgedNoticeId: string;
  isPro: boolean;
  launchCount: number;
  /** Videos started, counted once per player screen. */
  playbackCount: number;
  /** The one-time Ko-fi card has been shown and dismissed. */
  supportCardShown: boolean;
  /** The Appstore rating card was answered for good (Done, or a second Not now). */
  reviewCardDone: boolean;
  /** `playbackCount` when the rating card got its first Not now; 0 if never. */
  reviewCardSnoozedAt: number;
  version: 1;
}

export interface DisplayPreferences {
  imageSize: 'small' | 'medium' | 'large';
  imageType: 'Primary' | 'Thumb' | 'Banner';
}

export interface PlaybackPreferences {
  version: 1;
  /** Second-choice language for audio and subtitles; '' for none. */
  fallbackLanguage: string;
  hlsSegmentLengthSeconds: 0 | 2 | 3 | 4;
  /** Experiment: send HEVC transcodes as fMP4 instead of MPEG-TS. */
  hevcFmp4Experiment: boolean;
  maxBitrateBps: number;
  maxAudioChannels: 2 | 6 | 8;
  /** A language code, or `server` to follow the Jellyfin account. */
  preferredAudioLanguage: string;
  seekDurationSeconds: number;
  showPlaybackStats: boolean;
  showPlaybackTraces: boolean;
}

export interface UserPreferences extends AppearancePrefs {
  accountSortBy: 'lastUsed' | 'name';
  autoSignIn: 'disabled' | 'mostRecent';
  focusedBackdropEnabled: boolean;
  homeSections: {
    continueWatching: boolean;
    latestMovies: boolean;
    latestShows: boolean;
    nextUp: boolean;
    onNow: boolean;
  };
  /**
   * User-facing switch for the music section. Gating also requires the signed-in
   * user to actually have a music library — see hasMusicLibraries(). Both must
   * be true before Music or Playlists appear anywhere in the UI.
   */
  musicEnabled: boolean;
  maxStreamingBitrate:
    | 'auto'
    | '20000000'
    | '12000000'
    | '8000000'
    | '4000000'
    | '2000000';
  nextEpisodeAutoplay: boolean;
  nextEpisodeCountdownSeconds: 10 | 15 | 30;
  /**
   * Episodes that play in a row before "Continue watching?", counting the
   * one the viewer started. 0 never asks.
   */
  stillWatchingAfterEpisodes: StillWatchingAfter;
  /**
   * Minutes a shuffle plays unattended before "Continue watching?". 0 never
   * asks, for screens that play all night.
   */
  shuffleStillWatchingAfterMinutes: ShuffleStillWatchingAfter;
  preferredAudioLanguage: string;
  preferredSubtitleLanguage: string;
  seekDurationSeconds: 10 | 15 | 30 | 60;
  skipIntroCredits: 'ask' | 'auto' | 'ignore';
  subtitleMode: 'default' | 'alwaysOn' | 'alwaysOff' | 'forcedOnly';
  subtitleAppearance: 'shadow' | 'background';
  subtitleSize: SubtitleSize;
  subtitleColor: SubtitleColor;
}

export type SubtitleSize = 'small' | 'medium' | 'large' | 'extraLarge';
export type SubtitleColor = 'white' | 'gray' | 'yellow' | 'green' | 'cyan';

export const SUBTITLE_SIZES: ReadonlyArray<SubtitleSize> = [
  'small',
  'medium',
  'large',
  'extraLarge',
];

export const SUBTITLE_COLORS: ReadonlyArray<SubtitleColor> = [
  'white',
  'gray',
  'yellow',
  'green',
  'cyan',
];

const STORAGE_KEY = 'astra.serverProfiles.v1';
const APP_STATE_KEY = 'astra.appState.v1';
const DISPLAY_PREFERENCES_KEY = 'astra.displayPreferences.v1';
const USER_PREFERENCES_KEY = 'astra.userPreferences.v1';
const PLAYBACK_PREFS_KEY = 'astra.playbackPrefs.v1';
const RECENT_SEARCHES_KEY = 'astra.recentSearches.v1';
const RECENT_SEARCHES_LIMIT = 10;
const SERIES_TRACK_PICKS_KEY = 'astra.seriesTrackPicks.v1';
const SERIES_TRACK_PICKS_LIMIT = 200;
const VERSION_PICKS_KEY = 'astra.versionPicks.v1';
const VERSION_PICKS_LIMIT = 200;

const emptyConfig: ServerProfilesConfig = {
  version: 1,
  servers: [],
};

const emptyAppState: AppStateConfig = {
  acknowledgedNoticeId: '',
  isPro: false,
  launchCount: 0,
  playbackCount: 0,
  supportCardShown: false,
  reviewCardDone: false,
  reviewCardSnoozedAt: 0,
  version: 1,
};

const defaultDisplayPreferences: DisplayPreferences = {
  imageSize: 'medium',
  imageType: 'Primary',
};

export const SUBTITLE_MODES: ReadonlyArray<UserPreferences['subtitleMode']> = [
  'default',
  'alwaysOn',
  'alwaysOff',
  'forcedOnly',
];

export const defaultUserPreferences: UserPreferences = {
  ...DEFAULT_APPEARANCE,
  accountSortBy: 'lastUsed',
  autoSignIn: 'mostRecent',
  focusedBackdropEnabled: true,
  homeSections: {
    continueWatching: true,
    latestMovies: true,
    latestShows: true,
    nextUp: true,
    onNow: true,
  },
  maxStreamingBitrate: 'auto',
  musicEnabled: true,
  nextEpisodeAutoplay: false,
  nextEpisodeCountdownSeconds: 15,
  stillWatchingAfterEpisodes: 3,
  shuffleStillWatchingAfterMinutes: 240,
  preferredAudioLanguage: 'English',
  preferredSubtitleLanguage: 'English',
  seekDurationSeconds: 10,
  skipIntroCredits: 'ask',
  subtitleMode: 'default',
  subtitleAppearance: 'shadow',
  subtitleSize: 'medium',
  subtitleColor: 'white',
};

export const defaultPlaybackPrefs: PlaybackPreferences = {
  version: 1,
  fallbackLanguage: '',
  hlsSegmentLengthSeconds: 0,
  hevcFmp4Experiment: false,
  maxBitrateBps: 80000000,
  maxAudioChannels: 6,
  preferredAudioLanguage: 'server',
  seekDurationSeconds: 10,
  showPlaybackStats: false,
  showPlaybackTraces: false,
};

// Only an absent record means a fresh install. Never let a malformed or
// newer record become an empty list that the next profile write replaces.
interface ParsedServerProfiles extends ServerProfilesConfig {
  invalid: unknown[];
}

// Serialize read-modify-write operations per key. A failed write rejects
// its caller without poisoning later writes or blocking other records.
const mutationQueue = () => {
  let tail = Promise.resolve();
  return <T>(operation: () => Promise<T>): Promise<T> => {
    const result = tail.then(operation);
    tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  };
};

const serializeProfileMutation = mutationQueue();
const updateState = mutationQueue();
const updatePreferences = mutationQueue();
const updatePlayback = mutationQueue();

const isServerProfile = (value: unknown): value is ServerProfile => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const profile = value as Partial<ServerProfile>;
  return (
    typeof profile.id === 'string' &&
    typeof profile.name === 'string' &&
    typeof profile.serverUrl === 'string' &&
    profile.serverUrl.trim().length > 0 &&
    (profile.serverType === 'jellyfin' || profile.serverType === 'emby') &&
    (profile.username === undefined || typeof profile.username === 'string') &&
    typeof profile.userId === 'string' &&
    typeof profile.accessToken === 'string' &&
    typeof profile.lastUsed === 'number' &&
    Number.isFinite(profile.lastUsed)
  );
};

const parseConfig = (rawConfig: string | null): ParsedServerProfiles => {
  if (rawConfig === null) return {...emptyConfig, invalid: []};
  try {
    const parsed = JSON.parse(rawConfig);
    if (parsed?.version === 1 && Array.isArray(parsed.servers)) {
      const servers: ServerProfile[] = [];
      // Keep unreadable entries separate on the next write. Removing the
      // last usable profile must not create an all-invalid startup loop.
      const invalid: unknown[] = Array.isArray(parsed.unreadableServers)
        ? parsed.unreadableServers
        : [];
      for (const server of parsed.servers as unknown[]) {
        if (!isServerProfile(server)) {
          invalid.push(server);
          continue;
        }
        try {
          servers.push({
            ...server,
            serverUrl: normalizeServerUrl(server.serverUrl),
          });
        } catch {
          invalid.push(server);
        }
      }
      if (parsed.servers.length > 0 && servers.length === 0) {
        throw new Error('Unable to read saved server profiles.');
      }
      return {version: 1, servers, invalid};
    }
  } catch {
    // Do not propagate a parser message containing saved account data.
  }
  throw new Error('Unable to read saved server profiles.');
};

const readParsedServerProfiles = async (): Promise<ParsedServerProfiles> =>
  parseConfig(await AsyncStorage.getItem(STORAGE_KEY));

export const readServerProfiles = async (): Promise<ServerProfile[]> =>
  (await readParsedServerProfiles()).servers;

const writeServerProfilesNow = async (
  servers: ServerProfile[],
  invalid: unknown[] = [],
): Promise<void> => {
  const config = {
    version: 1 as const,
    servers: servers.map((server) => ({
      ...server,
      serverUrl: normalizeServerUrl(server.serverUrl),
    })),
    ...(invalid.length ? {unreadableServers: invalid} : {}),
  };
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(config));
};

export const writeServerProfiles = async (
  servers: ServerProfile[],
): Promise<void> =>
  serializeProfileMutation(async () => {
    const current = await readParsedServerProfiles();
    await writeServerProfilesNow(servers, current.invalid);
  });

const updateServerProfiles = (
  update: (profiles: ServerProfile[]) => ServerProfile[],
): Promise<ServerProfile[]> =>
  serializeProfileMutation(async () => {
    const current = await readParsedServerProfiles();
    const next = update(current.servers);
    await writeServerProfilesNow(next, current.invalid);
    return next;
  });

export const upsertServerProfile = async (
  profile: ServerProfile,
): Promise<void> => {
  const normalizedUrl = normalizeServerUrl(profile.serverUrl);
  await updateServerProfiles((profiles) => {
    // Match on id, or on server+user so profiles saved before ids included the
    // userId are replaced rather than duplicated.
    const nextProfiles = profiles.filter(
      (server) =>
        server.id !== profile.id &&
        !(
          normalizeServerUrl(server.serverUrl) === normalizedUrl &&
          server.userId === profile.userId
        ),
    );
    return [
      ...nextProfiles,
      {
        ...profile,
        lastUsed: profile.lastUsed || Date.now(),
        serverUrl: normalizedUrl,
      },
    ];
  });
};

/** The signed-in profile used most recently, from profiles already read. */
export const lastUsedServerProfile = (
  profiles: ServerProfile[],
): ServerProfile | null =>
  profiles
    .filter((profile) => profile.accessToken)
    .sort((left, right) => right.lastUsed - left.lastUsed)[0] ?? null;

export const getLastUsedServerProfile =
  async (): Promise<ServerProfile | null> =>
    lastUsedServerProfile(await readServerProfiles());

const parseAppState = (rawState: string | null): AppStateConfig => {
  if (!rawState) {
    return emptyAppState;
  }

  try {
    const parsed = JSON.parse(rawState);

    if (parsed?.version !== 1) {
      return emptyAppState;
    }

    return {
      acknowledgedNoticeId:
        typeof parsed.acknowledgedNoticeId === 'string'
          ? parsed.acknowledgedNoticeId
          : '',
      isPro: Boolean(parsed.isPro),
      launchCount: Number(parsed.launchCount) || 0,
      playbackCount: Number(parsed.playbackCount) || 0,
      supportCardShown: Boolean(parsed.supportCardShown),
      reviewCardDone: Boolean(parsed.reviewCardDone),
      reviewCardSnoozedAt: Number(parsed.reviewCardSnoozedAt) || 0,
      version: 1,
    };
  } catch {
    return emptyAppState;
  }
};

export const readAppState = async (): Promise<AppStateConfig> => {
  const rawState = await AsyncStorage.getItem(APP_STATE_KEY);
  return parseAppState(rawState);
};

const patchAppState = (
  patch: (current: AppStateConfig) => Partial<AppStateConfig>,
): Promise<AppStateConfig> =>
  updateState(async () => {
    const currentState = await readAppState();
    const state = patch(currentState);
    const nextState: AppStateConfig = {
      ...currentState,
      ...state,
      acknowledgedNoticeId:
        state.acknowledgedNoticeId ?? currentState.acknowledgedNoticeId,
      isPro: Boolean(state.isPro ?? currentState.isPro),
      launchCount: Number(state.launchCount ?? currentState.launchCount) || 0,
      playbackCount:
        Number(state.playbackCount ?? currentState.playbackCount) || 0,
      supportCardShown: Boolean(
        state.supportCardShown ?? currentState.supportCardShown,
      ),
      reviewCardDone: Boolean(
        state.reviewCardDone ?? currentState.reviewCardDone,
      ),
      reviewCardSnoozedAt:
        Number(state.reviewCardSnoozedAt ?? currentState.reviewCardSnoozedAt) ||
        0,
      version: 1,
    };

    await AsyncStorage.setItem(APP_STATE_KEY, JSON.stringify(nextState));

    return nextState;
  });

export const writeAppState = (state: Partial<AppStateConfig>) =>
  patchAppState(() => state);

export const incrementLaunchCount = async (): Promise<number> =>
  (await patchAppState(({launchCount}) => ({launchCount: launchCount + 1})))
    .launchCount;

/** Playbacks after which Astra shows the Ko-fi card, once. */
export const SUPPORT_CARD_AFTER_PLAYBACKS = 25;

export const recordPlayback = async (): Promise<number> =>
  (
    await patchAppState(({playbackCount}) => ({
      playbackCount: playbackCount + 1,
    }))
  ).playbackCount;

export const shouldShowSupportCard = (state: AppStateConfig): boolean =>
  !state.isPro &&
  !state.supportCardShown &&
  state.playbackCount >= SUPPORT_CARD_AFTER_PLAYBACKS;

/** Playbacks after which Astra asks for an Appstore rating. */
export const REVIEW_CARD_AFTER_PLAYBACKS = 8;
/** Playbacks between a first Not now and the one repeat ask. */
export const REVIEW_CARD_SNOOZE_PLAYBACKS = 15;

/**
 * The rating card asks at most twice: once after
 * `REVIEW_CARD_AFTER_PLAYBACKS` videos, and once more after a Not now. It asks
 * everyone the same way, whatever they think of Astra: no "do you like it?"
 * step that sends only happy viewers to the store.
 */
export const shouldShowReviewCard = (state: AppStateConfig): boolean => {
  if (state.reviewCardDone) {
    return false;
  }
  if (state.reviewCardSnoozedAt > 0) {
    return (
      state.playbackCount >=
      state.reviewCardSnoozedAt + REVIEW_CARD_SNOOZE_PLAYBACKS
    );
  }
  return state.playbackCount >= REVIEW_CARD_AFTER_PLAYBACKS;
};

/** Done ends the asks. Not now snoozes once; the second Not now also ends them. */
export const answerReviewCard = (answer: 'done' | 'later') =>
  patchAppState(({playbackCount, reviewCardSnoozedAt}) =>
    answer === 'done' || reviewCardSnoozedAt > 0
      ? {reviewCardDone: true}
      : {reviewCardSnoozedAt: Math.max(1, playbackCount)},
  );

export const setProStatus = async (isPro: boolean): Promise<void> => {
  await writeAppState({isPro});
};

export const getDisplayPreferences = async (): Promise<DisplayPreferences> => {
  const rawPreferences = await AsyncStorage.getItem(DISPLAY_PREFERENCES_KEY);

  if (!rawPreferences) {
    return defaultDisplayPreferences;
  }

  try {
    const parsed = JSON.parse(rawPreferences);

    return {
      imageSize: ['small', 'medium', 'large'].includes(parsed.imageSize)
        ? parsed.imageSize
        : defaultDisplayPreferences.imageSize,
      imageType: ['Primary', 'Thumb', 'Banner'].includes(parsed.imageType)
        ? parsed.imageType
        : defaultDisplayPreferences.imageType,
    };
  } catch {
    return defaultDisplayPreferences;
  }
};

export const setDisplayPreferences = async (
  preferences: DisplayPreferences,
): Promise<void> => {
  await AsyncStorage.setItem(
    DISPLAY_PREFERENCES_KEY,
    JSON.stringify({
      imageSize: preferences.imageSize,
      imageType: preferences.imageType,
    }),
  );
};

export type StillWatchingAfter = 0 | 3 | 5 | 10;
export const STILL_WATCHING_OPTIONS: StillWatchingAfter[] = [3, 5, 10, 0];
export type ShuffleStillWatchingAfter = 0 | 60 | 120 | 240 | 480;
export const SHUFFLE_STILL_WATCHING_OPTIONS: ShuffleStillWatchingAfter[] = [
  60, 120, 240, 480, 0,
];

/** The top bar layout and Home header styles, retired with the top bar. */
const RETIRED_PREFERENCES = ['navigationLayout', 'homeHeaderStyle'];

const parseUserPreferences = (
  rawPreferences: string | null,
): UserPreferences => {
  if (rawPreferences === null) {
    return defaultUserPreferences;
  }

  try {
    const parsed = JSON.parse(rawPreferences);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Invalid preferences');
    }
    const kept = {...parsed};
    // Settings this build retired are dropped, so the next save forgets them.
    for (const key of RETIRED_PREFERENCES) {
      delete kept[key];
    }

    return {
      ...defaultUserPreferences,
      ...kept,
      ...migrateAppearance(parsed),
      homeSections: {
        ...defaultUserPreferences.homeSections,
        ...(parsed.homeSections ?? {}),
      },
      subtitleAppearance:
        parsed.subtitleAppearance === 'background' ? 'background' : 'shadow',
      subtitleSize: SUBTITLE_SIZES.includes(parsed.subtitleSize)
        ? parsed.subtitleSize
        : defaultUserPreferences.subtitleSize,
      subtitleColor: SUBTITLE_COLORS.includes(parsed.subtitleColor)
        ? parsed.subtitleColor
        : defaultUserPreferences.subtitleColor,
      // The player applies this on every stream request, so a value this
      // build does not know must fall back to per-video behaviour rather
      // than silently disabling or forcing subtitles.
      subtitleMode: SUBTITLE_MODES.includes(parsed.subtitleMode)
        ? parsed.subtitleMode
        : defaultUserPreferences.subtitleMode,
      stillWatchingAfterEpisodes: STILL_WATCHING_OPTIONS.includes(
        parsed.stillWatchingAfterEpisodes,
      )
        ? parsed.stillWatchingAfterEpisodes
        : defaultUserPreferences.stillWatchingAfterEpisodes,
      shuffleStillWatchingAfterMinutes: SHUFFLE_STILL_WATCHING_OPTIONS.includes(
        parsed.shuffleStillWatchingAfterMinutes,
      )
        ? parsed.shuffleStillWatchingAfterMinutes
        : defaultUserPreferences.shuffleStillWatchingAfterMinutes,
    };
  } catch {
    throw new Error('Unable to read saved user preferences.');
  }
};

const saveUserPreferences = async (preferences: UserPreferences) => {
  await AsyncStorage.setItem(USER_PREFERENCES_KEY, JSON.stringify(preferences));
};

export const getUserPreferences = async (): Promise<UserPreferences> => {
  const raw = await AsyncStorage.getItem(USER_PREFERENCES_KEY);
  if (!raw || raw.includes('"appearanceMigrated"'))
    return parseUserPreferences(raw);
  // A concurrent Settings write may have already migrated this record.
  return updatePreferences(async () => {
    const latest = await AsyncStorage.getItem(USER_PREFERENCES_KEY);
    const preferences = parseUserPreferences(latest);
    if (latest && !latest.includes('"appearanceMigrated"')) {
      await saveUserPreferences(preferences);
    }
    return preferences;
  });
};

export const setUserPreferences = (preferences: UserPreferences) =>
  updatePreferences(() => saveUserPreferences(preferences));

export const updateUserPreferences = (
  patch: Partial<UserPreferences>,
): Promise<UserPreferences> =>
  updatePreferences(async () => {
    const current = parseUserPreferences(
      await AsyncStorage.getItem(USER_PREFERENCES_KEY),
    );
    const next: UserPreferences = {
      ...current,
      ...patch,
      homeSections: {
        ...current.homeSections,
        ...(patch.homeSections ?? {}),
      },
    };

    await saveUserPreferences(next);

    return next;
  });

const coercePlaybackPrefs = (parsed: Partial<PlaybackPreferences>) => {
  const hlsSegmentLengthSeconds = Number(parsed.hlsSegmentLengthSeconds);
  const maxBitrateBps = Number(parsed.maxBitrateBps);
  const maxAudioChannels = Number(parsed.maxAudioChannels);
  const seekDurationSeconds = Number(parsed.seekDurationSeconds);

  const preferences: PlaybackPreferences = {
    version: 1,
    fallbackLanguage:
      typeof parsed.fallbackLanguage === 'string'
        ? parsed.fallbackLanguage
        : defaultPlaybackPrefs.fallbackLanguage,
    hlsSegmentLengthSeconds: [0, 2, 3, 4].includes(hlsSegmentLengthSeconds)
      ? (hlsSegmentLengthSeconds as PlaybackPreferences['hlsSegmentLengthSeconds'])
      : defaultPlaybackPrefs.hlsSegmentLengthSeconds,
    hevcFmp4Experiment: parsed.hevcFmp4Experiment === true,
    maxBitrateBps: [
      4000000, 8000000, 12000000, 20000000, 40000000, 80000000, 120000000,
      200000000,
    ].includes(maxBitrateBps)
      ? maxBitrateBps
      : defaultPlaybackPrefs.maxBitrateBps,
    maxAudioChannels: [2, 6, 8].includes(maxAudioChannels)
      ? (maxAudioChannels as PlaybackPreferences['maxAudioChannels'])
      : defaultPlaybackPrefs.maxAudioChannels,
    preferredAudioLanguage:
      typeof parsed.preferredAudioLanguage === 'string'
        ? parsed.preferredAudioLanguage
        : defaultPlaybackPrefs.preferredAudioLanguage,
    seekDurationSeconds: [10, 15, 30, 60].includes(seekDurationSeconds)
      ? seekDurationSeconds
      : defaultPlaybackPrefs.seekDurationSeconds,
    showPlaybackStats:
      typeof parsed.showPlaybackStats === 'boolean'
        ? parsed.showPlaybackStats
        : defaultPlaybackPrefs.showPlaybackStats,
    showPlaybackTraces:
      typeof parsed.showPlaybackTraces === 'boolean'
        ? parsed.showPlaybackTraces
        : defaultPlaybackPrefs.showPlaybackTraces,
  };

  return preferences;
};

const parsePlaybackPreferences = (
  rawPreferences: string | null,
): PlaybackPreferences | null => {
  if (!rawPreferences) {
    return null;
  }

  try {
    const parsed = JSON.parse(rawPreferences);

    if (parsed?.version !== 1) {
      return defaultPlaybackPrefs;
    }

    return coercePlaybackPrefs(parsed);
  } catch {
    return defaultPlaybackPrefs;
  }
};

const migrateLegacyPlaybackPreferences =
  async (): Promise<PlaybackPreferences> => {
    // A fresh install has nothing to carry over and starts on the defaults,
    // including following the Jellyfin account's audio language.
    const raw = await AsyncStorage.getItem(USER_PREFERENCES_KEY);
    if (raw === null) return defaultPlaybackPrefs;
    const legacy = parseUserPreferences(raw);
    const migrated = coercePlaybackPrefs({
      maxBitrateBps:
        legacy.maxStreamingBitrate === 'auto'
          ? defaultPlaybackPrefs.maxBitrateBps
          : Number(legacy.maxStreamingBitrate),
      preferredAudioLanguage:
        legacy.preferredAudioLanguage === 'English'
          ? 'en'
          : legacy.preferredAudioLanguage,
      seekDurationSeconds: legacy.seekDurationSeconds,
    });

    await AsyncStorage.setItem(PLAYBACK_PREFS_KEY, JSON.stringify(migrated));

    return migrated;
  };

const readOrMigratePlayback = async () => {
  const raw = await AsyncStorage.getItem(PLAYBACK_PREFS_KEY);
  return parsePlaybackPreferences(raw) ?? migrateLegacyPlaybackPreferences();
};

// The first read may itself write a migration. Queue it with patches.
export const readPlaybackPreferences = (): Promise<PlaybackPreferences> =>
  updatePlayback(readOrMigratePlayback);

export const writePlaybackPreferences = (
  prefs: Partial<PlaybackPreferences>,
): Promise<PlaybackPreferences> =>
  updatePlayback(async () => {
    const current = await readOrMigratePlayback();
    const next = coercePlaybackPrefs({...current, ...prefs, version: 1});
    await AsyncStorage.setItem(PLAYBACK_PREFS_KEY, JSON.stringify(next));
    return next;
  });

export const signOutServerProfile = async (
  profileId: string,
): Promise<void> => {
  await updateServerProfiles((profiles) =>
    profiles.map((profile) =>
      profile.id === profileId ? {...profile, accessToken: ''} : profile,
    ),
  );
};

export const removeServerProfilesByUrl = async (
  serverUrl: string,
): Promise<void> => {
  const normalized = normalizeServerUrl(serverUrl);
  await updateServerProfiles((profiles) =>
    profiles.filter(
      (profile) => normalizeServerUrl(profile.serverUrl) !== normalized,
    ),
  );
};

/**
 * Point every account saved for one server at a new address, keeping the
 * server's name, its accounts and their sign-ins. Returns the updated list.
 */
export const changeServerAddress = async (
  oldUrl: string,
  newUrl: string,
): Promise<ServerProfile[]> => {
  const from = normalizeServerUrl(oldUrl);
  const to = normalizeServerUrl(newUrl);
  return updateServerProfiles((profiles) =>
    profiles.map((profile) =>
      normalizeServerUrl(profile.serverUrl) === from
        ? {...profile, serverUrl: to}
        : profile,
    ),
  );
};

export const removeServerProfile = async (profileId: string): Promise<void> => {
  await updateServerProfiles((profiles) =>
    profiles.filter((profile) => profile.id !== profileId),
  );
};

/**
 * Browse layout for a music section.
 *
 * Remembered per section rather than globally: albums and playlists read well
 * as posters, while a long artist list is easier to scan as a list. Jellyfin's
 * client also keeps these independent, which is the one thing about its music
 * browse worth copying.
 *
 * ("Postcard" is deliberately not offered — it is near-identical to poster.)
 */
export type MusicViewMode = 'poster' | 'list';

export type MusicSection = 'artists' | 'albums' | 'genres' | 'playlists';

const MUSIC_VIEW_MODE_KEY = 'astra.musicViewModes.v1';

const defaultMusicViewModes: Record<MusicSection, MusicViewMode> = {
  albums: 'poster',
  artists: 'poster',
  genres: 'poster',
  playlists: 'poster',
};

const readMusicViewModes = async (): Promise<
  Record<MusicSection, MusicViewMode>
> => {
  const raw = await AsyncStorage.getItem(MUSIC_VIEW_MODE_KEY);

  if (!raw) {
    return defaultMusicViewModes;
  }

  try {
    const parsed = JSON.parse(raw);

    return {...defaultMusicViewModes, ...parsed};
  } catch {
    return defaultMusicViewModes;
  }
};

export const getMusicViewMode = async (
  section: MusicSection,
): Promise<MusicViewMode> => (await readMusicViewModes())[section];

export const setMusicViewMode = async (
  section: MusicSection,
  mode: MusicViewMode,
): Promise<void> => {
  const modes = await readMusicViewModes();

  await AsyncStorage.setItem(
    MUSIC_VIEW_MODE_KEY,
    JSON.stringify({...modes, [section]: mode}),
  );
};

type StoredSeriesTrackPicks = Record<
  string,
  SeriesTrackPick & {updatedAt: number}
>;

const readSeriesTrackPicks = async (): Promise<StoredSeriesTrackPicks> => {
  try {
    const parsed = JSON.parse(
      (await AsyncStorage.getItem(SERIES_TRACK_PICKS_KEY)) ?? '{}',
    );
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

/** Key a series per account, so two people on one stick keep their own picks. */
export const seriesTrackPickKey = (userId: string, seriesId: string) =>
  `${userId}:${seriesId}`;

export const readSeriesTrackPick = async (
  key: string,
): Promise<SeriesTrackPick | undefined> => {
  const pick = (await readSeriesTrackPicks())[key];
  return pick ? {audio: pick.audio, subtitle: pick.subtitle} : undefined;
};

/**
 * Records an audio or subtitle choice for a series, keeping the other half
 * of an earlier pick. Only the most recent series are kept.
 */
export const rememberSeriesTrackPick = async (
  key: string,
  pick: SeriesTrackPick,
): Promise<void> => {
  const picks = await readSeriesTrackPicks();
  picks[key] = {...picks[key], ...pick, updatedAt: Date.now()};
  const kept = Object.entries(picks)
    .sort(([, a], [, b]) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
    .slice(0, SERIES_TRACK_PICKS_LIMIT);
  await AsyncStorage.setItem(
    SERIES_TRACK_PICKS_KEY,
    JSON.stringify(Object.fromEntries(kept)),
  );
};

/** Key recent searches per server profile and account. */
export const recentSearchKey = (profile: ServerProfile): string =>
  `${profile.id ?? profile.serverUrl}:${profile.userId}`;

type StoredRecentSearches = Record<string, string[]>;

const readAllRecentSearches = async (): Promise<StoredRecentSearches> => {
  try {
    const parsed = JSON.parse(
      (await AsyncStorage.getItem(RECENT_SEARCHES_KEY)) ?? '{}',
    );
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

export const readRecentSearches = async (
  profileKey: string,
): Promise<string[]> => {
  const list = (await readAllRecentSearches())[profileKey];
  return Array.isArray(list) ? list : [];
};

/** Newest first, case-insensitive de-dupe, terms under 2 characters ignored. */
export const addRecentSearch = async (
  profileKey: string,
  term: string,
): Promise<string[]> => {
  const trimmed = term.trim();
  const all = await readAllRecentSearches();
  const current = Array.isArray(all[profileKey]) ? all[profileKey] : [];
  if (trimmed.length < 2) return current;
  const next = [
    trimmed,
    ...current.filter((entry) => entry.toLowerCase() !== trimmed.toLowerCase()),
  ].slice(0, RECENT_SEARCHES_LIMIT);
  all[profileKey] = next;
  await AsyncStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(all));
  return next;
};

export const clearRecentSearches = async (
  profileKey: string,
): Promise<void> => {
  const all = await readAllRecentSearches();
  delete all[profileKey];
  await AsyncStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(all));
};

type StoredVersionPicks = Record<
  string,
  {mediaSourceId: string; updatedAt: number}
>;

const readVersionPicks = async (): Promise<StoredVersionPicks> => {
  try {
    const parsed = JSON.parse(
      (await AsyncStorage.getItem(VERSION_PICKS_KEY)) ?? '{}',
    );
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

/** The media source last chosen for a title, if any. */
export const readVersionPick = async (
  itemId: string,
): Promise<string | undefined> =>
  (await readVersionPicks())[itemId]?.mediaSourceId || undefined;

/** Remembers which version of a title was picked. Only the newest titles are kept. */
export const writeVersionPick = async (
  itemId: string,
  mediaSourceId: string,
): Promise<void> => {
  const picks = await readVersionPicks();
  picks[itemId] = {mediaSourceId, updatedAt: Date.now()};
  const kept = Object.entries(picks)
    .sort(([, a], [, b]) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
    .slice(0, VERSION_PICKS_LIMIT);
  await AsyncStorage.setItem(
    VERSION_PICKS_KEY,
    JSON.stringify(Object.fromEntries(kept)),
  );
};

/** Forgets the remembered version of a title, so the server's default plays. */
export const clearVersionPick = async (itemId: string): Promise<void> => {
  const picks = await readVersionPicks();
  if (!(itemId in picks)) {
    return;
  }
  delete picks[itemId];
  await AsyncStorage.setItem(VERSION_PICKS_KEY, JSON.stringify(picks));
};
