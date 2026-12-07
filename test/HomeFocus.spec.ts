import {launchFocus, verticalTarget} from '../src/screens/HomeScreen/focus';
import {homeBack} from '../src/screens/HomeScreen/homeFocus';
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
  it('starts on the hero when there are hero titles', () => {
    expect(launchFocus([row('continue', 2)], true)).toBe('hero');
  });

  it('starts on the hero even with no rows', () => {
    expect(launchFocus([row('continue', 0)], true)).toBe('hero');
  });

  it('starts at the first card of Row 1 without a hero', () => {
    expect(
      launchFocus([row('continue', 2), row('latestMovies', 3)], false),
    ).toEqual({row: 0, col: 0});
  });

  it('starts at the first non-empty row when Row 1 is empty', () => {
    expect(
      launchFocus(
        [row('continue', 0), row('onNow', 0), row('latestMovies', 2)],
        false,
      ),
    ).toEqual({row: 2, col: 0});
  });

  it('returns rail with neither a hero nor a populated row', () => {
    expect(launchFocus([row('continue', 0)], false)).toBe('rail');
  });
});

describe('homeBack', () => {
  it('returns to the hero from the rows', () => {
    expect(homeBack('rows')).toBe('toHero');
  });

  it('asks to exit from the hero', () => {
    expect(homeBack('hero')).toBe('exitPrompt');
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
