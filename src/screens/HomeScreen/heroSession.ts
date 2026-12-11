/**
 * The hero's picks and the title on show, kept outside React: Home unmounts
 * whenever another screen opens, and the hero must come back on the same set
 * and the same title. Picked once per profile (per app launch), and again only
 * if the libraries it may pick from change.
 */
import type {JellyfinMediaItem} from '../../services/jellyfin/types';

export interface HeroEntry {
  key: string;
  failed?: boolean;
  promise: Promise<JellyfinMediaItem[]>;
  items?: JellyfinMediaItem[];
  /** The title on show when Home last unmounted. */
  index: number;
}

const entries = new WeakMap<object, HeroEntry>();

/** The entry for this profile and library set, loading it the first time. */
export const heroEntry = (
  profile: object,
  key: string,
  load: () => Promise<JellyfinMediaItem[]>,
): HeroEntry => {
  const existing = entries.get(profile);
  if (existing?.key === key && !existing.failed) {
    return existing;
  }
  const entry: HeroEntry = {
    key,
    index: 0,
    promise: Promise.resolve()
      .then(load)
      .catch(() => {
        // Keep this render settled, but allow Retry or a remount to load again.
        entry.failed = true;
        return [];
      }),
  };
  entry.promise.then((items) => {
    entry.items = items;
  });
  entries.set(profile, entry);
  return entry;
};

/** The entry if it is already there, without starting a load. */
export const peekHeroEntry = (
  profile: object | null,
  key: string,
): HeroEntry | undefined => {
  const entry = profile ? entries.get(profile) : undefined;
  return entry?.key === key ? entry : undefined;
};
