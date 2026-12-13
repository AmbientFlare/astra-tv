import {launchFocus, verticalTarget} from '../src/screens/HomeScreen/focus';
import type {HomeRowModel} from '../src/screens/HomeScreen/rows';
import type {JellyfinMediaItem} from '../src/services/jellyfin/types';

const items = (count: number) =>
  Array.from({length: count}, (_, i) => ({id: String(i)} as JellyfinMediaItem));
const row = (id: string, count: number): HomeRowModel => ({
  id: id as HomeRowModel['id'],
  title: id,
  shape: 'landscape',
  items: items(count),
});

describe('launchFocus', () => {
  it('starts at the first card of Row 1 when populated', () => {
    expect(launchFocus([row('continue', 2), row('latestMovies', 3)])).toEqual({
      row: 0,
      col: 0,
    });
  });

  it('starts at the first non-empty row when Row 1 is empty', () => {
    expect(
      launchFocus([
        row('continue', 0),
        row('onNow', 0),
        row('latestMovies', 2),
      ]),
    ).toEqual({row: 2, col: 0});
  });

  it('returns rail when there are no populated rows', () => {
    expect(launchFocus([row('continue', 0)])).toBe('rail');
  });
});

describe('verticalTarget', () => {
  const rows = [
    row('continue', 4),
    row('latestMovies', 2),
    row('latestShows', 5),
  ];

  it('uses the remembered column for the destination row', () => {
    expect(verticalTarget(rows, {row: 0, col: 3}, 'down', {1: 1})).toEqual({
      row: 1,
      col: 1,
    });
  });

  it('clamps to the last card in a shorter row', () => {
    expect(verticalTarget(rows, {row: 0, col: 3}, 'down', {})).toEqual({
      row: 1,
      col: 1,
    });
  });

  it('returns null above row zero', () => {
    expect(verticalTarget(rows, {row: 0, col: 0}, 'up', {})).toBeNull();
  });
});
