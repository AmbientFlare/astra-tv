import {
  applyKey,
  CHARACTER_KEYS,
  combineSearch,
  createSearchRunner,
  groupResults,
} from '../src/screens/SearchScreen/searchModel';

const media = (id: string, type: string) => ({id, name: id, type});
const person = {id: 'p', name: 'Person', hasImage: false};
const channel = {id: 'c', name: 'Channel', isFavorite: false};

describe('searchModel', () => {
  it('groups and orders results and omits empty categories', () => {
    expect(
      groupResults(
        'x',
        [media('e', 'Episode'), media('s', 'Series'), media('m', 'Movie')],
        [person],
        [channel],
      ).rows.map((row) => row.category),
    ).toEqual(['movies', 'shows', 'episodes', 'people', 'channels']);
    expect(
      groupResults('x', [media('m', 'Movie')], [], []).rows.map(
        (row) => row.category,
      ),
    ).toEqual(['movies']);
  });

  it('a Video item lands in other', () => {
    const rows = groupResults('x', [media('v', 'Video')], [], []).rows;
    expect(rows.map((row) => row.category)).toEqual(['other']);
  });

  it('other comes after channels', () => {
    expect(
      groupResults(
        'x',
        [media('v', 'MusicVideo'), media('m', 'Movie')],
        [person],
        [channel],
      ).rows.map((row) => row.category),
    ).toEqual(['movies', 'people', 'channels', 'other']);
  });

  it('drops an older response once a newer query starts', async () => {
    let resolveOld!: (value: ReturnType<typeof groupResults>) => void;
    const runner = createSearchRunner((term) =>
      term === 'ab'
        ? new Promise((resolve) => {
            resolveOld = resolve;
          })
        : Promise.resolve(groupResults(term, [], [], [])),
    );
    const old = runner.run('ab');
    await runner.run('abc');
    resolveOld(groupResults('ab', [], [], []));
    await expect(old).resolves.toBe('stale');
  });

  it('keeps successful categories if one source rejects', () => {
    const combined = combineSearch([
      {status: 'fulfilled', value: [media('m', 'Movie')]},
      {status: 'fulfilled', value: [person]},
      {status: 'rejected', reason: new Error('offline')},
    ]);
    expect(combined.rows.map((row) => row.category)).toEqual([
      'movies',
      'people',
    ]);
  });

  it('reports a failure when both media and people searches fail', () => {
    const offline = new Error('offline');
    expect(() =>
      combineSearch([
        {status: 'rejected', reason: offline},
        {status: 'rejected', reason: new Error('also offline')},
        {status: 'fulfilled', value: [channel]},
      ]),
    ).toThrow(offline);
  });

  it('applies character bar keys', () => {
    expect(applyKey('ab', 'backspace')).toBe('a');
    expect(applyKey('ab', 'clear')).toBe('');
    expect(applyKey('a', 'space')).toBe('a ');
    expect(CHARACTER_KEYS).toHaveLength(40);
  });
});
