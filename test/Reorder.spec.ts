import {moveRow, togglePin} from '../src/screens/SettingsScreen/reorder';
import type {HomeRowSetting} from '../src/services/storage/appearance';

describe('moveRow', () => {
  it('swaps with the requested neighbour', () => {
    expect(moveRow(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c']);
    expect(moveRow(['a', 'b', 'c'], 1, 1)).toEqual(['a', 'c', 'b']);
  });

  it('does not move beyond either end', () => {
    const rows = ['a', 'b'];
    expect(moveRow(rows, 0, -1)).toEqual(rows);
    expect(moveRow(rows, 1, 1)).toEqual(rows);
    expect(moveRow(rows, 4, -1)).toEqual(rows);
  });
});

describe('togglePin', () => {
  const rows: HomeRowSetting[] = [
    {id: 'continue', visible: true},
    {id: 'favorites', visible: true},
  ];

  it('inserts a visible pin immediately before favorites and removes it again', () => {
    const pinned = togglePin(rows, 'collection-1');
    expect(pinned).toEqual([
      rows[0],
      {id: 'pin:collection-1', visible: true},
      rows[1],
    ]);
    expect(togglePin(pinned, 'collection-1')).toEqual(rows);
  });
});
