import {
  clampColumn,
  columnCount,
  isSeeAllColumn,
  NARROW,
  ROW_VISIBLE_ITEMS,
  seeAllFor,
  beltCenter,
  beltMotion,
  beltRange,
  beltWidth,
  BELT_DIM,
  SLIVER,
  SQUARE,
  WIDE,
} from '../src/screens/HomeScreen/rowStrip';
import {buildHomeRows, HomeRowModel} from '../src/screens/HomeScreen/rows';
import type {JellyfinLibrary} from '../src/services/jellyfin';

const items = (n: number) =>
  Array.from({length: n}, (_, i) => ({
    id: `i${i}`,
    name: `i${i}`,
    type: 'Movie',
  }));

const libraries: JellyfinLibrary[] = [
  {id: 'M1', name: 'Films', type: 'movies'},
  {id: 'T1', name: 'Shows', type: 'tvshows'},
  {id: 'T2', name: 'Kids Shows', type: 'tvshows'},
  {id: 'A1', name: 'Songs', type: 'music'},
];
const ctx = {libraries, hiddenIds: [] as string[]};

const built = (id: 'latestMovies' | 'continue', n: number) =>
  buildHomeRows([{id, visible: true}], {[id]: items(n)}, [], ctx)[0];

it('pins the geometry from the spec', () => {
  expect(ROW_VISIBLE_ITEMS).toBe(20);
  expect(WIDE).toEqual({width: 267, height: 150});
  expect(NARROW).toEqual({width: 100, height: 150, gap: 10});
  expect(SLIVER).toBe(20);
  expect(SQUARE).toBe(150);
});

describe('columns', () => {
  it('a one-card row has one column, no sliver and no See all', () => {
    const row = built('latestMovies', 1);
    expect(columnCount(row)).toBe(1);
    expect(row.seeAll).toBeUndefined();
  });

  it('a row of exactly twenty has no See all', () => {
    const row = built('latestMovies', 20);
    expect(row.items).toHaveLength(20);
    expect(row.seeAll).toBeUndefined();
    expect(columnCount(row)).toBe(20);
  });

  it('a longer row shows twenty then See all as the last column', () => {
    const row = built('latestMovies', 24);
    expect(row.items).toHaveLength(20);
    expect(row.seeAll).toBeDefined();
    expect(columnCount(row)).toBe(21);
    expect(isSeeAllColumn(row, 20)).toBe(true);
    expect(isSeeAllColumn(row, 19)).toBe(false);
    expect(clampColumn(row, 99)).toBe(20);
  });

  it('Row 1 keeps its 24 cards and has no See all', () => {
    const row = built('continue', 24);
    expect(row.items).toHaveLength(24);
    expect(row.seeAll).toBeUndefined();
  });

  it('a remembered column clamps to a row that shrank', () => {
    expect(clampColumn(built('latestMovies', 3), 15)).toBe(2);
    expect(clampColumn(built('latestMovies', 3), -1)).toBe(0);
  });

  it('mounts the cells a slide can show, with room for a held run to trail', () => {
    // 550 wide fits five cases past the spot; two behind cover a lagging belt.
    expect(beltRange(10, 10, 21, 550)).toEqual({start: 8, end: 17});
    expect(beltRange(9, 10, 21, 550)).toEqual({start: 7, end: 17});
    expect(beltRange(11, 10, 21, 550)).toEqual({start: 8, end: 18});
    expect(beltRange(0, 0, 3, 550)).toEqual({start: 0, end: 3});
  });
});

/** Evaluates an Animated interpolation config at one input, extending at the ends. */
const at = (
  config: {inputRange: number[]; outputRange: number[]; extrapolate?: string},
  x: number,
): number => {
  const {inputRange: ins, outputRange: outs} = config;
  const clamp = config.extrapolate === 'clamp';
  if (clamp && x <= ins[0]) {
    return outs[0];
  }
  if (clamp && x >= ins[ins.length - 1]) {
    return outs[outs.length - 1];
  }
  let k = 0;
  while (k < ins.length - 2 && x > ins[k + 1]) {
    k += 1;
  }
  const t = (x - ins[k]) / (ins[k + 1] - ins[k]);
  return outs[k] + t * (outs[k + 1] - outs[k]);
};

describe('the belt', () => {
  // Distance d is the item's index minus the belt position; 0 is the spot.
  it('opens the item on the spot to the wide size and keeps the rest narrow', () => {
    expect(beltWidth(0, true)).toBe(WIDE.width);
    expect(beltWidth(1, true)).toBe(NARROW.width);
    expect(beltWidth(-1, true)).toBe(NARROW.width);
    expect(beltWidth(-0.5, true)).toBe((WIDE.width + NARROW.width) / 2);
    expect(beltWidth(0, false)).toBe(NARROW.width);
  });

  it('lays the focused row out as sliver, wide spot, then narrow cases', () => {
    const left = (d: number) => beltCenter(d, true) - beltWidth(d, true) / 2;
    // The sliver shows the last SLIVER points of the case before the spot.
    expect(left(-1) + NARROW.width).toBe(SLIVER);
    expect(left(0)).toBe(SLIVER + NARROW.gap);
    expect(left(1)).toBe(SLIVER + NARROW.gap + WIDE.width + NARROW.gap);
    expect(left(2) - left(1)).toBe(NARROW.width + NARROW.gap);
    expect(left(-2)).toBe(left(-1) - NARROW.width - NARROW.gap);
  });

  it('lays an unfocused row out as narrow cases from its column', () => {
    const left = (d: number) => beltCenter(d, false) - NARROW.width / 2;
    expect(left(0)).toBe(0);
    expect(left(3)).toBe(3 * (NARROW.width + NARROW.gap));
  });

  it('moves each item through the bump as the belt position slides', () => {
    const motion = beltMotion(4, true);
    const x = (p: number) => at(motion.translateX, p) + WIDE.width / 2;
    expect(x(4)).toBe(beltCenter(0, true));
    expect(x(3)).toBe(beltCenter(1, true));
    expect(x(3.5)).toBe(beltCenter(0.5, true));
    expect(x(5)).toBe(beltCenter(-1, true));
    expect(x(9)).toBe(beltCenter(-5, true));
    expect(x(0)).toBe(beltCenter(4, true));
    expect(at(motion.frameScale, 4)).toBe(1);
    expect(at(motion.frameScale, 2)).toBe(NARROW.width / WIDE.width);
    expect(at(motion.frameScale, 4.5)).toBeCloseTo(
      beltWidth(-0.5, true) / WIDE.width,
    );
  });

  it('raises the item on the spot and dims the one in the sliver', () => {
    const motion = beltMotion(4, true);
    expect(at(motion.raise, 4)).toBeGreaterThan(1);
    expect(at(motion.raise, 3)).toBe(1);
    expect(at(motion.raise, 6)).toBe(1);
    expect(at(motion.opacity, 4)).toBe(1);
    expect(at(motion.opacity, 3)).toBe(1);
    expect(at(motion.opacity, 5)).toBe(BELT_DIM);
  });

  it('neither raises nor dims an unfocused row', () => {
    const motion = beltMotion(4, false);
    expect(at(motion.raise, 4)).toBe(1);
    expect(at(motion.opacity, 6)).toBe(1);
    expect(at(motion.frameScale, 4)).toBe(NARROW.width / WIDE.width);
    expect(at(motion.translateX, 6) + WIDE.width / 2).toBe(
      beltCenter(-2, false),
    );
  });
});

describe('seeAllFor', () => {
  it('a library row opens that library, newest first', () => {
    expect(seeAllFor('lib:T1', ctx)).toEqual({
      kind: 'library',
      libraryId: 'T1',
      sort: {by: 'dateAdded', descending: true},
    });
  });

  it('latest movies with one movie library opens it', () => {
    expect(seeAllFor('latestMovies', ctx)).toEqual({
      kind: 'library',
      libraryId: 'M1',
      sort: {by: 'dateAdded', descending: true},
    });
  });

  it('latest shows across two TV libraries opens the series view', () => {
    expect(seeAllFor('latestShows', ctx)).toMatchObject({
      kind: 'scope',
      scope: {kind: 'all', itemTypes: ['Series']},
      sort: {by: 'dateAdded', descending: true},
    });
  });

  it('a hidden TV library leaves the one visible library', () => {
    expect(seeAllFor('latestShows', {libraries, hiddenIds: ['T2']})).toEqual({
      kind: 'library',
      libraryId: 'T1',
      sort: {by: 'dateAdded', descending: true},
    });
  });

  it('latest movies with two movie libraries opens the movies view', () => {
    const two = [...libraries, {id: 'M2', name: 'More', type: 'movies'}];
    expect(
      seeAllFor('latestMovies', {libraries: two, hiddenIds: []}),
    ).toMatchObject({kind: 'scope', scope: {itemTypes: ['Movie']}});
  });

  it('favorites opens the favorites view by name', () => {
    expect(seeAllFor('favorites', ctx)).toMatchObject({
      kind: 'scope',
      scope: {kind: 'all', itemTypes: ['Movie', 'Series']},
      sort: {by: 'name', descending: false},
      filters: {favorites: true},
    });
  });

  it('a pinned collection opens itself', () => {
    expect(seeAllFor('pin:C9', ctx)).toEqual({kind: 'item', itemId: 'C9'});
  });

  it('music opens the albums tab, On Now opens Live TV', () => {
    expect(seeAllFor('latestMusic', ctx)).toEqual({
      kind: 'music',
      tab: 'albums',
    });
    expect(seeAllFor('onNow', ctx)).toEqual({kind: 'liveTv'});
  });

  it('Row 1 has none', () => {
    expect(seeAllFor('continue', ctx)).toBeUndefined();
  });
});

it('a long library row from the extras gets its See all', () => {
  const extra: HomeRowModel = {
    id: 'lib:T1',
    title: 'Shows',
    shape: 'poster',
    items: items(24),
  };
  const [row] = buildHomeRows([], {}, [extra], ctx);
  expect(row.items).toHaveLength(20);
  expect(row.seeAll).toMatchObject({kind: 'library', libraryId: 'T1'});
});
