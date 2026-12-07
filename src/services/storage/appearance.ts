/**
 * Appearance settings for the Part 1 navigation and Home redesign, and the
 * one-time move from the older Home toggles to them.
 */

export type NavigationLayout = 'left_rail' | 'top_bar';
export type HomeHeaderStyle = 'dynamic_stage' | 'compact' | 'featured_hero';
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
  navigationLayout: NavigationLayout;
  /** 'home' or a library id. */
  startupScreen: string;
  homeHeaderStyle: HomeHeaderStyle;
  spoilerProtection: SpoilerProtection;
  showTechnicalBadges: boolean;
  accentColor: AccentColorId;
  homeRows: HomeRowSetting[];
  railLibraryOrder: string[];
  hiddenRailLibraryIds: string[];
  appearanceMigrated: true;
}

export const NAVIGATION_LAYOUTS: NavigationLayout[] = ['left_rail', 'top_bar'];
export const HOME_HEADER_STYLES: HomeHeaderStyle[] = [
  'dynamic_stage',
  'compact',
  'featured_hero',
];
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
      'onNow',
      'latestMovies',
      'latestShows',
      'latestMusic',
      'favorites',
    ] as const
  ).map((id) => ({id, visible: true}));

export const DEFAULT_APPEARANCE: AppearancePrefs = {
  navigationLayout: 'left_rail',
  startupScreen: 'home',
  homeHeaderStyle: 'dynamic_stage',
  spoilerProtection: 'off',
  showTechnicalBadges: true,
  accentColor: 'astra_violet',
  homeRows: defaultRows(),
  railLibraryOrder: [],
  hiddenRailLibraryIds: [],
  appearanceMigrated: true,
};

/** The older Home settings the migration reads. */
interface LegacyHomePrefs {
  focusedBackdropEnabled?: boolean;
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
  return rows.some(({id}) => id === 'latestMusic') ? rows : withMusic(rows);
};

/**
 * A list saved before Recently Added Music existed gets it, visible, after
 * its last Recently Added row, or at the end when it has none.
 */
const withMusic = (rows: HomeRowSetting[]): HomeRowSetting[] => {
  let last = -1;
  rows.forEach(({id}, index) => {
    if (id.startsWith('latest')) {
      last = index;
    }
  });
  const at = last < 0 ? rows.length : last + 1;
  return [
    ...rows.slice(0, at),
    {id: 'latestMusic', visible: true},
    ...rows.slice(at),
  ];
};

const fromLegacy = (stored: LegacyHomePrefs): Partial<AppearancePrefs> => {
  const s = stored.homeSections ?? {};
  const rowOneOff = s.continueWatching === false && s.nextUp === false;
  const hidden: Partial<Record<HomeRowId, boolean>> = {
    continue: rowOneOff,
    onNow: s.onNow === false,
    latestMovies: s.latestMovies === false,
    latestShows: s.latestShows === false,
  };
  return {
    homeHeaderStyle:
      stored.focusedBackdropEnabled === false ? 'compact' : 'dynamic_stage',
    homeRows: defaultRows().map((row) => ({
      ...row,
      visible: !hidden[row.id],
    })),
  };
};

/**
 * Returns complete, valid appearance settings. A record saved before these
 * settings existed is converted from the old Home toggles; a record already
 * converted keeps its values, with unknown ones reset to the defaults.
 */
export const migrateAppearance = (stored: StoredPrefs): AppearancePrefs => {
  const source: StoredPrefs = stored.appearanceMigrated
    ? stored
    : {...stored, ...fromLegacy(stored)};

  return {
    navigationLayout: oneOf(
      NAVIGATION_LAYOUTS,
      source.navigationLayout,
      DEFAULT_APPEARANCE.navigationLayout,
    ),
    startupScreen:
      typeof source.startupScreen === 'string' && source.startupScreen
        ? source.startupScreen
        : 'home',
    homeHeaderStyle: oneOf(
      HOME_HEADER_STYLES,
      source.homeHeaderStyle,
      DEFAULT_APPEARANCE.homeHeaderStyle,
    ),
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
