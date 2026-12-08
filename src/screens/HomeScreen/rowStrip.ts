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

/*
 * The belt: every item in a row rides one track that slides one case per
 * press. Where the spot sits the belt has a bump: the item there opens out
 * to the wide size and rises a little, and the one behind it drops into the
 * dimmed sliver. Distance d is an item's index minus the belt position, so
 * d = 0 is the spot, d = -1 the sliver and d >= 1 the cases after the spot.
 */
const STEP = NARROW.width + NARROW.gap;
/** Where the spot starts, measured from the belt's left edge. */
export const BELT_SPOT_X = SLIVER + NARROW.gap;
/** The item on the spot stands this much larger than the cases beside it. */
export const BELT_RAISE = 1.06;
/** The sliver case shows at this opacity (matches the card art's dimmer). */
export const BELT_DIM = 0.45;
/** Far enough past any row's length that the belt's ends stay straight. */
const FAR = 1000;

/** How wide the item d places from the belt position stands. */
export const beltWidth = (d: number, focused: boolean): number =>
  focused && Math.abs(d) < 1
    ? WIDE.width - (WIDE.width - NARROW.width) * Math.abs(d)
    : NARROW.width;

/** The horizontal centre of the item d places from the belt position. */
export const beltCenter = (d: number, focused: boolean): number => {
  if (!focused) {
    return d * STEP + NARROW.width / 2;
  }
  const behind = BELT_SPOT_X - NARROW.gap - NARROW.width / 2;
  const spot = BELT_SPOT_X + WIDE.width / 2;
  const after = BELT_SPOT_X + WIDE.width + NARROW.gap + NARROW.width / 2;
  if (d <= -1) {
    return behind + (d + 1) * STEP;
  }
  if (d < 0) {
    return spot + (spot - behind) * d;
  }
  if (d < 1) {
    return spot + (after - spot) * d;
  }
  return after + (d - 1) * STEP;
};

type Interpolation = {
  inputRange: number[];
  outputRange: number[];
  extrapolate?: 'clamp';
};

export interface BeltMotion {
  /** The cell's shift, for a cell WIDE.width wide whose centre is the item's. */
  translateX: Interpolation;
  /** The backing frame's horizontal scale, from narrow to wide. */
  frameScale: Interpolation;
  /** The whole cell's scale: the bump at the spot. */
  raise: Interpolation;
  opacity: Interpolation;
}

/**
 * How item `index` moves as the belt position runs, as interpolations of
 * that position, so one native-driven value moves the whole row.
 */
export const beltMotion = (index: number, focused: boolean): BeltMotion => {
  const narrow = NARROW.width / WIDE.width;
  const shift = (d: number) => beltCenter(d, focused) - WIDE.width / 2;
  if (!focused) {
    return {
      translateX: {
        inputRange: [index - 1, index],
        outputRange: [shift(1), shift(0)],
      },
      frameScale: {
        inputRange: [index, index + 1],
        outputRange: [narrow, narrow],
        extrapolate: 'clamp',
      },
      raise: {
        inputRange: [index, index + 1],
        outputRange: [1, 1],
        extrapolate: 'clamp',
      },
      opacity: {
        inputRange: [index, index + 1],
        outputRange: [1, 1],
        extrapolate: 'clamp',
      },
    };
  }
  const near = [index - 1, index, index + 1];
  return {
    translateX: {
      inputRange: [index - 1 - FAR, ...near, index + 1 + FAR],
      outputRange: [1 + FAR, 1, 0, -1, -1 - FAR].map(shift),
    },
    frameScale: {
      inputRange: near,
      outputRange: [narrow, 1, narrow],
      extrapolate: 'clamp',
    },
    raise: {
      inputRange: near,
      outputRange: [1, BELT_RAISE, 1],
      extrapolate: 'clamp',
    },
    opacity: {
      inputRange: [index, index + 1],
      outputRange: [1, BELT_DIM],
      extrapolate: 'clamp',
    },
  };
};

/**
 * The belt cells worth mounting: two behind the lower of the previous and
 * current column (a held run lets the belt trail the column) to a window's
 * width past the higher one. The rest sit outside the clipped belt.
 */
export const beltRange = (
  previous: number,
  column: number,
  count: number,
  windowWidth: number,
): {start: number; end: number} => {
  const span = Math.ceil(windowWidth / STEP);
  return {
    start: Math.max(0, Math.min(previous, column) - 2),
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
