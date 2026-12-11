import {
  acrossLibraries,
  newestFirst,
  scopeParentIds,
  visibleLibraries,
} from '../src/services/jellyfin/libraryScope';
import type {JellyfinLibrary} from '../src/services/jellyfin';

const libs: JellyfinLibrary[] = [
  {id: 'L1', name: 'Films', type: 'movies'},
  {id: 'L2', name: 'Kids Films', type: 'movies'},
  {id: 'L3', name: 'Shows', type: 'tvshows'},
];

const item = (id: string, dateCreated?: string) => ({
  id,
  name: id,
  type: 'Movie',
  dateCreated,
});

describe('visibleLibraries', () => {
  it('drops hidden ids and keeps order', () => {
    expect(visibleLibraries(libs, ['L2']).map(({id}) => id)).toEqual([
      'L1',
      'L3',
    ]);
  });

  it('ignores hidden ids that match no library', () => {
    expect(visibleLibraries(libs, ['gone', 'stale'])).toEqual(libs);
  });
});

describe('scopeParentIds', () => {
  it('is null when nothing is hidden', () => {
    expect(scopeParentIds(libs, [])).toBeNull();
  });

  it('is null when the hidden ids match no library', () => {
    expect(scopeParentIds(libs, ['stale'])).toBeNull();
  });

  it('lists nothing when libraries are hidden but none are known yet', () => {
    // An unknown (still loading, or failed) list is not "nothing hidden".
    expect(scopeParentIds([], ['L2'])).toEqual([]);
    expect(scopeParentIds([], ['L2'], ['movies'])).toEqual([]);
  });

  it('lists the visible libraries when one is hidden', () => {
    expect(scopeParentIds(libs, ['L2'])).toEqual(['L1', 'L3']);
  });

  it('narrows to the given collection types', () => {
    expect(scopeParentIds(libs, ['L2'], ['movies'])).toEqual(['L1']);
  });
});

describe('acrossLibraries', () => {
  it('makes one call with no parent when nothing is hidden', async () => {
    const fetch = jest.fn(async () => [item('a')]);
    await expect(acrossLibraries(null, fetch)).resolves.toEqual([item('a')]);
    expect(fetch.mock.calls).toEqual([[undefined]]);
  });

  it('keeps one copy of a title pulled in from another server', async () => {
    const copy = (id: string, locationType?: string) => ({
      ...item(id),
      locationType,
      providerIds: {Tmdb: '9'},
    });
    const one = await acrossLibraries(null, async () => [
      copy('remote', 'Remote'),
      copy('local'),
    ]);
    expect(one.map(({id}) => id)).toEqual(['local']);
    const many = await acrossLibraries(['L1', 'L2'], async (parentId) =>
      parentId === 'L1' ? [copy('local')] : [copy('remote', 'Remote')],
    );
    expect(many.map(({id}) => id)).toEqual(['local']);
  });

  it('merges, dedupes, sorts newest first and caps', async () => {
    const fetch = jest.fn(async (parentId?: string) =>
      parentId === 'a'
        ? [item('x', '2026-01-01'), item('shared', '2026-03-01')]
        : [item('shared', '2026-03-01'), item('y', '2026-02-01')],
    );
    const result = await acrossLibraries(['a', 'b'], fetch, {
      compare: newestFirst,
      limit: 2,
    });
    expect(fetch.mock.calls).toEqual([['a'], ['b']]);
    expect(result.map(({id}) => id)).toEqual(['shared', 'y']);
  });

  it('still returns the other libraries when one request fails', async () => {
    const fetch = jest.fn(async (parentId?: string) => {
      if (parentId === 'a') {
        throw new Error('timeout');
      }
      return [item('y')];
    });
    await expect(acrossLibraries(['a', 'b'], fetch)).resolves.toEqual([
      item('y'),
    ]);
  });

  it('rejects only when every request fails', async () => {
    const fetch = jest.fn(async () => {
      throw new Error('down');
    });
    await expect(acrossLibraries(['a', 'b'], fetch)).rejects.toThrow('down');
  });
});

describe('newestFirst', () => {
  it('puts items without a date last', () => {
    expect(
      [item('none'), item('old', '2025-01-01'), item('new', '2026-01-01')]
        .sort(newestFirst)
        .map(({id}) => id),
    ).toEqual(['new', 'old', 'none']);
  });
});
