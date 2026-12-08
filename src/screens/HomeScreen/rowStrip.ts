/**
 * The geometry and focus model of a Home row: the selected card sits wide at
 * the left, the rest are narrow cases sliding under it, and a long row ends in
 * a See all tile that opens the matching Library view.
 */
import {t} from '../../i18n';
import {visibleLibraries} from '../../services/jellyfin/libraryScope';
import type {JellyfinLibrary} from '../../services/jellyfin/types';
import type {HomeRowId} from '../../services/storage/appearance';
import type {
  LibraryFilters,
  LibraryInitialSort,
  LibraryScope,
} from '../LibraryScreen/libraryQuery';
import type {HomeRowModel} from './rows';

/** Cards a row shows before its See all tile. */
export const ROW_VISIBLE_ITEMS = 20;
/** The selected card. */
export const WIDE = {width: 267, height: 150};
/** Every other card: a DVD case. */
export const NARROW = {width: 100, height: 150, gap: 10};
/** How much of the card before the selected one stays in view. */
export const SLIVER = 20;
/** Album art. */
export const SQUARE = 150;

export type {LibraryScope};

type Sort = LibraryInitialSort;

export type SeeAllTarget =
  | {kind: 'library'; libraryId: string; sort: Sort}
  | {
      kind: 'scope';
      scope: LibraryScope;
      sort: Sort;
      filters?: Partial<LibraryFilters>;
    }
  | {kind: 'item'; itemId: string; title?: string}
  | {kind: 'music'; tab: 'albums'}
  | {kind: 'liveTv'};

const NEWEST: Sort = {by: 'dateAdded', descending: true};

/** The favorites view: movies and shows from every visible library. */
export const favoritesScope = (): LibraryScope => ({
  kind: 'all',
  itemTypes: ['Movie', 'Series'],
  title: t('nav.favorites'),
});

export const columnCount = (row: HomeRowModel): number =>
  row.items.length + (row.seeAll ? 1 : 0);

export const isSeeAllColumn = (row: HomeRowModel, column: number): boolean =>
  Boolean(row.seeAll) && column === row.items.length;

export const clampColumn = (row: HomeRowModel, column: number): number =>
  Math.max(0, Math.min(column, columnCount(row) - 1));

export const sliverIndex = (column: number): number | null =>
  column > 0 ? column - 1 : null;

export const stripOffset = (column: number): number =>
  -column * (NARROW.width + NARROW.gap);

/**
 * The track cells worth mounting: from the lower of the previous and current
 * column (the case sliding out under the spot) to a window's width past the
 * higher one. The rest sit outside the clipped window during any slide.
 */
export const trackRange = (
  previous: number,
  column: number,
  count: number,
  windowWidth: number,
): {start: number; end: number} => {
  const span = Math.ceil(windowWidth / (NARROW.width + NARROW.gap));
  return {
    start: Math.max(0, Math.min(previous, column)),
    end: Math.min(count, Math.max(previous, column) + 2 + span),
  };
};

const latest = (
  type: string,
  itemType: 'Movie' | 'Series',
  title: string,
  ctx: {libraries: JellyfinLibrary[]; hiddenIds: readonly string[]},
): SeeAllTarget => {
  const matching = visibleLibraries(ctx.libraries, ctx.hiddenIds).filter(
    (library) => library.type?.toLowerCase() === type,
  );
  return matching.length === 1
    ? {kind: 'library', libraryId: matching[0].id, sort: NEWEST}
    : {
        kind: 'scope',
        scope: {kind: 'all', itemTypes: [itemType], title},
        sort: NEWEST,
      };
};

export const seeAllFor = (
  rowId: HomeRowId,
  ctx: {
    libraries: JellyfinLibrary[];
    hiddenIds: readonly string[];
    pinItemId?: string;
    /** The row's heading, which names a pinned collection's page. */
    title?: string;
  },
): SeeAllTarget | undefined => {
  if (rowId.startsWith('lib:')) {
    return {kind: 'library', libraryId: rowId.slice(4), sort: NEWEST};
  }
  if (rowId.startsWith('pin:')) {
    return {
      kind: 'item',
      itemId: ctx.pinItemId ?? rowId.slice(4),
      title: ctx.title,
    };
  }
  switch (rowId) {
    case 'latestMovies':
      return latest('movies', 'Movie', t('nav.movies'), ctx);
    case 'latestShows':
      return latest('tvshows', 'Series', t('nav.tvShows'), ctx);
    case 'favorites':
      return {
        kind: 'scope',
        scope: favoritesScope(),
        sort: {by: 'name', descending: false},
        filters: {favorites: true},
      };
    case 'latestMusic':
      return {kind: 'music', tab: 'albums'};
    case 'onNow':
      return {kind: 'liveTv'};
    default:
      return undefined;
  }
};
