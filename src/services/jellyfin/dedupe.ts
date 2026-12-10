import type {JellyfinMediaItem} from './types';

/** Provider ids that name the same title on every server. */
const PROVIDERS = ['tmdb', 'imdb', 'tvdb'];
/** Types a server extension can pull in a second copy of. */
const TITLE_TYPES = new Set(['movie', 'series', 'video', 'musicvideo']);

/** Every key that marks an item as the same title as another. */
const keysOf = (item: JellyfinMediaItem): string[] => {
  const keys = [`id:${item.id}`];
  const type = (item.type ?? '').toLowerCase();
  if (!TITLE_TYPES.has(type)) {
    return keys;
  }
  for (const [provider, value] of Object.entries(item.providerIds ?? {})) {
    const name = provider.toLowerCase();
    if (value && PROVIDERS.includes(name)) {
      keys.push(`${type}:${name}:${String(value).toLowerCase()}`);
    }
  }
  if (item.productionYear) {
    const name = (item.name ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
    keys.push(`${type}:name:${name}:${item.productionYear}`);
  }
  return keys;
};

const isRemote = (item: JellyfinMediaItem) =>
  item.locationType?.toLowerCase() === 'remote';

/**
 * One copy of each title. Copies are items with the same id, a shared
 * TMDB/IMDb/TVDB id, or the same name and year, of the same type; the
 * server's own copy wins over a remote one and takes the first one's
 * place. Items matching one in `shown` (an earlier page) are dropped.
 * Episodes, seasons and people pass through.
 */
export const dedupeItems = (
  items: JellyfinMediaItem[],
  shown: JellyfinMediaItem[] = [],
): JellyfinMediaItem[] => {
  const seen = new Map<string, number>();
  for (const item of shown) {
    for (const key of keysOf(item)) {
      seen.set(key, -1);
    }
  }
  const out: JellyfinMediaItem[] = [];
  for (const item of items) {
    const keys = keysOf(item);
    const hit = keys.map((key) => seen.get(key)).find((at) => at !== undefined);
    if (hit === undefined) {
      keys.forEach((key) => seen.set(key, out.length));
      out.push(item);
    } else if (hit >= 0 && isRemote(out[hit]) && !isRemote(item)) {
      out[hit] = item;
      keys.forEach((key) => seen.set(key, hit));
    } else if (hit >= 0) {
      keys.forEach((key) => seen.has(key) || seen.set(key, hit));
    }
  }
  return out;
};
