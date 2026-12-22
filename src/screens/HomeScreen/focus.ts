import type {HomeRowModel} from './rows';

export interface HomePosition {
  row: number;
  col: number;
}

/** Where focus lands when Home opens: the hero, else Row 1 card 1, else the menu. */
export function launchFocus(
  rows: HomeRowModel[],
  hasHero: boolean,
): 'hero' | HomePosition | 'rail' {
  if (hasHero) {
    return 'hero';
  }
  const row = rows.findIndex((candidate) => candidate.items.length > 0);
  return row < 0 ? 'rail' : {row, col: 0};
}

export function verticalTarget(
  rows: HomeRowModel[],
  from: HomePosition,
  dir: 'up' | 'down',
  remembered: Partial<Record<number, number>>,
): HomePosition | null {
  const row = from.row + (dir === 'up' ? -1 : 1);
  if (row < 0 || row >= rows.length || !rows[row].items.length) return null;
  const col = remembered[row] ?? from.col;
  return {row, col: Math.max(0, Math.min(col, rows[row].items.length - 1))};
}
