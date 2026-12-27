import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import {t} from '../../i18n';
import type {
  HomeRowId,
  HomeRowSetting,
} from '../../services/storage/appearance';
import type {JellyfinLibrary} from '../../services/jellyfin/types';
import {ROW_VISIBLE_ITEMS, seeAllFor, SeeAllTarget} from './rowStrip';

export interface HomeRowModel {
  id: HomeRowId;
  title: string;
  shape: 'landscape' | 'poster' | 'channel' | 'square';
  items: JellyfinMediaItem[];
  /** Where the row's See all tile goes; only on rows cut short. */
  seeAll?: SeeAllTarget;
}

export const ROW_HEIGHT: Record<HomeRowModel['shape'], number> = {
  // Card art plus its title and subtitle lines.
  landscape: 99 + 34,
  poster: 150 + 34,
  channel: 99 + 34,
  square: 150 + 34,
};

const rowInfo: Partial<
  Record<
    HomeRowId,
    {titleKey: Parameters<typeof t>[0]; shape: HomeRowModel['shape']}
  >
> = {
  continue: {titleKey: 'home.continueWatching', shape: 'landscape'},
  nextUp: {titleKey: 'home.nextUp', shape: 'landscape'},
  onNow: {titleKey: 'home.onNow', shape: 'channel'},
  latestMovies: {titleKey: 'home.latestMovies', shape: 'poster'},
  latestShows: {titleKey: 'home.latestShows', shape: 'poster'},
  latestMusic: {titleKey: 'home.latestMusic', shape: 'square'},
  favorites: {titleKey: 'library.favorites', shape: 'poster'},
};

const NO_SCOPE = {libraries: [] as JellyfinLibrary[], hiddenIds: []};

/**
 * A row with somewhere to send See all shows its first 20 cards and the tile;
 * one without (Row 1) keeps every card it loaded.
 */
const withSeeAll = (
  row: HomeRowModel,
  ctx: {libraries: JellyfinLibrary[]; hiddenIds: readonly string[]},
): HomeRowModel => {
  if (row.items.length <= ROW_VISIBLE_ITEMS) {
    return row;
  }
  const seeAll = seeAllFor(row.id, {...ctx, title: row.title});
  return seeAll
    ? {...row, items: row.items.slice(0, ROW_VISIBLE_ITEMS), seeAll}
    : row;
};

/** Builds visible, populated rows in preference order, then appends library rows. */
export function buildHomeRows(
  settings: HomeRowSetting[],
  data: Partial<Record<HomeRowId, JellyfinMediaItem[]>>,
  extra: HomeRowModel[],
  ctx: {
    libraries: JellyfinLibrary[];
    hiddenIds: readonly string[];
  } = NO_SCOPE,
): HomeRowModel[] {
  const rows: HomeRowModel[] = [];
  const otherRows = new Map(extra.map((row) => [row.id, row]));
  const nextUpApart = settings.some(
    ({id, visible}) => id === 'nextUp' && visible,
  );
  for (const setting of settings) {
    const other = otherRows.get(setting.id);
    otherRows.delete(setting.id);
    if (!setting.visible) {
      continue;
    }
    const items = data[setting.id] ?? other?.items ?? [];
    if (items.length === 0) {
      continue;
    }
    const info = rowInfo[setting.id];
    if (info) {
      rows.push({
        id: setting.id,
        // Named for both halves while it holds both.
        title:
          setting.id === 'continue' && !nextUpApart
            ? `${t('home.continueWatching')} & ${t('home.nextUp')}`
            : t(info.titleKey),
        shape: info.shape,
        items,
      });
    } else if (other) {
      rows.push({...other, items});
    }
  }
  const unplaced = [...otherRows.values()].filter((row) => row.items.length);
  // Music sits at the very bottom unless the user moved it up.
  const musicLast = rows.at(-1)?.id === 'latestMusic';
  return (
    musicLast
      ? [...rows.slice(0, -1), ...unplaced, ...rows.slice(-1)]
      : [...rows, ...unplaced]
  ).map((row) => withSeeAll(row, ctx));
}
