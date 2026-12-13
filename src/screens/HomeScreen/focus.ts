import type {HomeRowModel} from './rows';

export interface HomePosition {
  row: number;
  col: number;
}

export function launchFocus(rows: HomeRowModel[]): HomePosition | 'rail' {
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
