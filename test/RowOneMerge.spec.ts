import {mergeRowOne, ROW_ONE_LIMIT} from '../src/screens/HomeScreen/rowOne';
import type {JellyfinMediaItem} from '../src/services/jellyfin/types';

const item = (over: Partial<JellyfinMediaItem>): JellyfinMediaItem => ({
  id: 'x',
  name: 'x',
  type: 'Episode',
  ...over,
});

describe('mergeRowOne', () => {
  it('orders resume items newest first', () => {
    const merged = mergeRowOne(
      [
        item({id: 'a', lastPlayedDate: '2026-01-01T00:00:00Z'}),
        item({id: 'b', lastPlayedDate: '2026-03-01T00:00:00Z'}),
        item({id: 'c'}),
      ],
      [],
    );
    expect(merged.map((i) => i.id)).toEqual(['b', 'a', 'c']);
  });

  it('drops Next Up episodes of a series already resuming, and duplicates', () => {
    const merged = mergeRowOne(
      [item({id: 'r1', seriesId: 's1'})],
      [
        item({id: 'n1', seriesId: 's1'}),
        item({id: 'n2', seriesId: 's2'}),
        item({id: 'r1', seriesId: 's9'}),
        item({id: 'n2', seriesId: 's2'}),
      ],
    );
    expect(merged.map((i) => i.id)).toEqual(['r1', 'n2']);
  });

  it('keeps at most 24 items', () => {
    const many = Array.from({length: 15}, (_, i) => item({id: `r${i}`}));
    const more = Array.from({length: 15}, (_, i) =>
      item({id: `n${i}`, seriesId: `s${i}`}),
    );
    expect(ROW_ONE_LIMIT).toBe(24);
    expect(mergeRowOne(many, more)).toHaveLength(24);
  });

  it('is empty for empty inputs', () => {
    expect(mergeRowOne([], [])).toEqual([]);
  });
});
