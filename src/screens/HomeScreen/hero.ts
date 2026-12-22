/**
 * The Home hero's titles and art: up to ten random movies and shows from the
 * visible movie and TV libraries, each shown with the best art it has.
 */
import {getRandomTitles} from '../../services/jellyfin/itemCollections';
import {visibleLibraries} from '../../services/jellyfin/libraryScope';
import type {
  JellyfinLibrary,
  JellyfinMediaItem,
} from '../../services/jellyfin/types';
import type {ServerProfile} from '../../services/storage';

export const HERO_SIZE = 10;

/** A Primary image at least this wide for its height fills the frame. */
const WIDE_RATIO = 1.3;
/** The crisp poster, sized for a 500 dp tall hero. */
const POSTER_WIDTH = 540;
/** The blurred fill only needs a tiny copy. */
const FILL_WIDTH = 96;

export type HeroArt =
  | {kind: 'cover'; url: string}
  | {kind: 'posterOnBlur'; url: string; fillUrl: string}
  | null;

const itemTypes: Record<string, 'Movie' | 'Series'> = {
  movies: 'Movie',
  tvshows: 'Series',
};

export const heroLibraries = (
  libraries: JellyfinLibrary[],
  hiddenIds: readonly string[],
): Array<{id: string; itemType: 'Movie' | 'Series'}> =>
  visibleLibraries(libraries, hiddenIds).flatMap(({id, type}) => {
    const itemType = itemTypes[type?.toLowerCase() ?? ''];
    return itemType ? [{id, itemType}] : [];
  });

const withWidth = (url: string, width: number) =>
  /[?&]fillWidth=\d+/.test(url)
    ? url.replace(/([?&]fillWidth=)\d+/, `$1${width}`)
    : `${url}${url.includes('?') ? '&' : '?'}fillWidth=${width}`;

export const chooseHeroArt = (item: JellyfinMediaItem): HeroArt => {
  const wide =
    item.backdropUrl ??
    item.thumbUrl ??
    ((item.primaryImageAspectRatio ?? 0) >= WIDE_RATIO
      ? item.imageUrl
      : undefined);
  if (wide) {
    return {kind: 'cover', url: wide};
  }
  if (item.imageUrl) {
    return {
      kind: 'posterOnBlur',
      url: withWidth(item.imageUrl, POSTER_WIDTH),
      fillUrl: withWidth(item.imageUrl, FILL_WIDTH),
    };
  }
  return null;
};

export const pickHeroItems = (
  pools: JellyfinMediaItem[][],
  random: () => number = Math.random,
): JellyfinMediaItem[] => {
  const seen = new Set<string>();
  const items = pools.flat().filter((item) => {
    if (seen.has(item.id) || !chooseHeroArt(item)) {
      return false;
    }
    seen.add(item.id);
    return true;
  });
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items.slice(0, HERO_SIZE);
};

export const loadHeroCandidates = async (
  profile: ServerProfile,
  libraries: JellyfinLibrary[],
  hiddenIds: readonly string[],
  random?: () => number,
): Promise<JellyfinMediaItem[]> => {
  const eligible = heroLibraries(libraries, hiddenIds);
  if (eligible.length === 0) {
    return [];
  }
  const settled = await Promise.allSettled(
    eligible.map(({id, itemType}) =>
      getRandomTitles(
        profile.serverUrl,
        profile.accessToken,
        profile.userId,
        id,
        itemType,
      ),
    ),
  );
  if (settled.every((result) => result.status === 'rejected')) {
    throw new Error('All hero libraries failed to load');
  }
  return pickHeroItems(
    settled.flatMap((result) =>
      result.status === 'fulfilled' ? [result.value] : [],
    ),
    random,
  );
};
