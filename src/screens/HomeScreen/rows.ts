import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import {t} from '../../i18n';
import type {
  HomeRowId,
  HomeRowSetting,
  HomeHeaderStyle,
  NavigationLayout,
} from '../../services/storage/appearance';

export interface HomeRowModel {
  id: HomeRowId;
  title: string;
  shape: 'landscape' | 'poster' | 'channel';
  items: JellyfinMediaItem[];
}

export const ROW_HEIGHT: Record<HomeRowModel['shape'], number> = {
  // Card art plus its title and subtitle lines.
  landscape: 99 + 34,
  poster: 150 + 34,
  channel: 99 + 34,
};

const rowInfo: Partial<
  Record<
    HomeRowId,
    {titleKey: Parameters<typeof t>[0]; shape: HomeRowModel['shape']}
  >
> = {
  continue: {titleKey: 'home.continueWatching', shape: 'landscape'},
  onNow: {titleKey: 'home.onNow', shape: 'channel'},
  latestMovies: {titleKey: 'home.latestMovies', shape: 'poster'},
  latestShows: {titleKey: 'home.latestShows', shape: 'poster'},
  favorites: {titleKey: 'library.favorites', shape: 'poster'},
};

/** Builds visible, populated rows in preference order, then appends library rows. */
export function buildHomeRows(
  settings: HomeRowSetting[],
  data: Partial<Record<HomeRowId, JellyfinMediaItem[]>>,
  extra: HomeRowModel[],
): HomeRowModel[] {
  const rows: HomeRowModel[] = [];
  const otherRows = new Map(extra.map((row) => [row.id, row]));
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
        title: t(info.titleKey),
        shape: info.shape,
        items,
      });
    } else if (other) {
      rows.push({...other, items});
    }
  }
  return [
    ...rows,
    ...[...otherRows.values()].filter((row) => row.items.length),
  ];
}

export function rowAnchorOffset(
  headerStyle: HomeHeaderStyle,
  layout: NavigationLayout,
): number {
  const base =
    headerStyle === 'dynamic_stage'
      ? 243
      : headerStyle === 'featured_hero'
      ? 324
      : 32;
  return base + (layout === 'top_bar' ? 28 : 0);
}
