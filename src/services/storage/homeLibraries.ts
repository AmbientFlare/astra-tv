/**
 * Which libraries feed Home's rows. The choice is kept per server; the side
 * rail and the hero have their own settings and are not affected.
 */
import type {AppearancePrefs, HomeRowId, HomeRowSetting} from './appearance';

const NONE: string[] = [];

/** The library ids left out of Home's rows on this server. */
export const homeRowHiddenFor = (
  prefs: AppearancePrefs,
  serverKey: string,
): string[] => prefs.homeRowHiddenLibraries?.[serverKey] ?? NONE;

/** The preference change that stores `hiddenIds` for this server. */
export const withHomeLibraries = (
  prefs: AppearancePrefs,
  serverKey: string,
  hiddenIds: string[],
): Partial<AppearancePrefs> => ({
  homeRowHiddenLibraries: {
    ...prefs.homeRowHiddenLibraries,
    [serverKey]: hiddenIds,
  },
});

/**
 * Moves Recently Added Music and the rows of music libraries to the end,
 * keeping every other order as it was.
 */
export const musicLast = (
  rows: HomeRowSetting[],
  musicLibraryIds: string[],
): HomeRowSetting[] => {
  const isMusic = ({id}: {id: HomeRowId}) =>
    id === 'latestMusic' ||
    (id.startsWith('lib:') && musicLibraryIds.includes(id.slice(4)));
  return [...rows.filter((row) => !isMusic(row)), ...rows.filter(isMusic)];
};
