import {
  clampColumn,
  columnCount,
  isSeeAllColumn,
  NARROW,
  ROW_VISIBLE_ITEMS,
  seeAllFor,
  sliverIndex,
  SLIVER,
  SQUARE,
  stripOffset,
  trackRange,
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
    expect(sliverIndex(0)).toBeNull();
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

  it('the sliver is the card before the selected one', () => {
    expect(sliverIndex(4)).toBe(3);
  });

  it('slides the narrow cases so the next one follows the wide spot', () => {
    expect(stripOffset(3)).toBe(-330);
    expect(stripOffset(0)).toBe(-0);
  });

  it('mounts only the cells a slide can show', () => {
    // 550 wide fits five cases; the slide also shows the one under the spot.
    expect(trackRange(10, 10, 21, 550)).toEqual({start: 10, end: 17});
    expect(trackRange(9, 10, 21, 550)).toEqual({start: 9, end: 17});
    expect(trackRange(11, 10, 21, 550)).toEqual({start: 10, end: 18});
    expect(trackRange(0, 0, 3, 550)).toEqual({start: 0, end: 3});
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
