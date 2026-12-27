/**
 * Appearance settings for the Home redesign, and the one-time move from the
 * older Home toggles to them.
 */

export type SpoilerProtection =
  | 'off'
  | 'blur_thumbs'
  | 'blur_thumbs_and_hide_synopsis';
export type AccentColorId =
  | 'jellyfin_blue'
  | 'astra_violet'
  | 'emerald'
  | 'amber';
export type HomeRowId =
  | 'continue'
  | 'nextUp'
  | 'onNow'
  | 'latestMovies'
  | 'latestShows'
  | 'latestMusic'
  | 'favorites'
  | `pin:${string}`
  | `lib:${string}`;

export interface HomeRowSetting {
  id: HomeRowId;
  visible: boolean;
}

export interface AppearancePrefs {
  /** 'home' or a library id. */
  startupScreen: string;
  spoilerProtection: SpoilerProtection;
  showTechnicalBadges: boolean;
  accentColor: AccentColorId;
  homeRows: HomeRowSetting[];
  railLibraryOrder: string[];
  hiddenRailLibraryIds: string[];
  /** Library ids left out of Home's rows, per server (serverCapabilityKey). */
  homeRowHiddenLibraries: Record<string, string[]>;
  appearanceMigrated: true;
}

export const SPOILER_PROTECTIONS: SpoilerProtection[] = [
  'off',
  'blur_thumbs',
  'blur_thumbs_and_hide_synopsis',
];
export const ACCENT_COLOR_IDS: AccentColorId[] = [
  'astra_violet',
  'emerald',
  'amber',
  'jellyfin_blue',
];

const defaultRows = (): HomeRowSetting[] =>
  (
    [
      'continue',
      'nextUp',
      'onNow',
      'latestMovies',
      'latestShows',
      'favorites',
      'latestMusic',
    ] as const
  ).map((id) => ({id, visible: true}));

export const DEFAULT_APPEARANCE: AppearancePrefs = {
  startupScreen: 'home',
  spoilerProtection: 'off',
  showTechnicalBadges: true,
  accentColor: 'astra_violet',
  homeRows: defaultRows(),
  railLibraryOrder: [],
  hiddenRailLibraryIds: [],
  homeRowHiddenLibraries: {},
  appearanceMigrated: true,
};

/** The older Home settings the migration reads. */
interface LegacyHomePrefs {
  homeSections?: Partial<{
    continueWatching: boolean;
    latestMovies: boolean;
    latestShows: boolean;
    nextUp: boolean;
    onNow: boolean;
  }>;
}

type StoredPrefs = LegacyHomePrefs &
  Partial<Omit<AppearancePrefs, 'appearanceMigrated'>> & {
    appearanceMigrated?: boolean;
  };

const oneOf = <T>(allowed: readonly T[], value: unknown, fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback;

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v) => typeof v === 'string') : [];

const validHiddenByServer = (value: unknown): Record<string, string[]> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }
  const result: Record<string, string[]> = {};
  for (const [key, ids] of Object.entries(value)) {
    if (Array.isArray(ids)) {
      result[key] = strings(ids);
    }
  }
  return result;
};

const validRows = (value: unknown): HomeRowSetting[] => {
  if (!Array.isArray(value)) {
    return defaultRows();
  }
  const rows = value.filter(
    (r): r is HomeRowSetting =>
      !!r && typeof r.id === 'string' && typeof r.visible === 'boolean',
  );
  if (!rows.length) {
    return defaultRows();
  }
  const complete = rows.some(({id}) => id === 'latestMusic')
    ? rows
    : withMusic(rows);
  return complete.some(({id}) => id === 'nextUp')
    ? complete
    : withNextUp(complete);
};

/**
 * A list saved before Next Up could be its own row gets it below Continue
 * Watching, which held both: hidden if that was hidden, on otherwise.
 */
const withNextUp = (rows: HomeRowSetting[]): HomeRowSetting[] => {
  const at = rows.findIndex(({id}) => id === 'continue') + 1;
  return [
    ...rows.slice(0, at),
    {id: 'nextUp', visible: at === 0 || rows[at - 1].visible},
    ...rows.slice(at),
  ];
};

/** A list saved before Recently Added Music existed gets it, visible, last. */
const withMusic = (rows: HomeRowSetting[]): HomeRowSetting[] => [
  ...rows,
  {id: 'latestMusic', visible: true},
];

const fromLegacy = (stored: LegacyHomePrefs): Partial<AppearancePrefs> => {
  const s = stored.homeSections ?? {};
  const hidden: Partial<Record<HomeRowId, boolean>> = {
    continue: s.continueWatching === false,
    nextUp: s.nextUp === false,
    onNow: s.onNow === false,
    latestMovies: s.latestMovies === false,
    latestShows: s.latestShows === false,
  };
  return {
    homeRows: defaultRows().map((row) => ({
      ...row,
      visible: !hidden[row.id],
    })),
  };
};

/**
 * Returns complete, valid appearance settings. A record saved before these
 * settings existed is converted from the old Home toggles; a record already
 * converted keeps its values, with unknown ones reset to the defaults. The
 * retired layout and header style settings are never carried over.
 */
export const migrateAppearance = (stored: StoredPrefs): AppearancePrefs => {
  const source: StoredPrefs = stored.appearanceMigrated
    ? stored
    : {...stored, ...fromLegacy(stored)};

  return {
    startupScreen:
      typeof source.startupScreen === 'string' && source.startupScreen
        ? source.startupScreen
        : 'home',
    spoilerProtection: oneOf(
      SPOILER_PROTECTIONS,
      source.spoilerProtection,
      DEFAULT_APPEARANCE.spoilerProtection,
    ),
    showTechnicalBadges:
      typeof source.showTechnicalBadges === 'boolean'
        ? source.showTechnicalBadges
        : true,
    accentColor: oneOf(
      ACCENT_COLOR_IDS,
      source.accentColor,
      DEFAULT_APPEARANCE.accentColor,
    ),
    homeRows: validRows(source.homeRows),
    railLibraryOrder: strings(source.railLibraryOrder),
    hiddenRailLibraryIds: strings(source.hiddenRailLibraryIds),
    homeRowHiddenLibraries: validHiddenByServer(source.homeRowHiddenLibraries),
    appearanceMigrated: true,
  };
};

/** The startup screen to open: a library that no longer exists opens Home. */
export const resolveStartupScreen = (
  startupScreen: string,
  libraryIds: string[],
): string =>
  startupScreen !== 'home' && libraryIds.includes(startupScreen)
    ? startupScreen
    : 'home';
