jest.mock('../src/services/deviceIdentity', () => ({
  initializeDeviceIdentity: jest.fn(async () => 'test-installation'),
  getDeviceId: () => 'test-installation',
}));

import {
  nextInCollection,
  resetCollectionCache,
} from '../src/services/jellyfin/collections';

const film = (id: string, extra: object = {}) => ({
  Id: id,
  Type: 'Movie',
  ...extra,
});
const films = (prefix: string, count: number) =>
  Array.from({length: count}, (_, i) => film(`${prefix}${i}`));

const mockFetch = (
  boxSets: Array<{Id: string}>,
  children: Record<string, unknown[]>,
) => {
  const calls: string[] = [];
  global.fetch = jest.fn(async (url: string) => {
    calls.push(url);
    const parsed = new URL(url);
    const parent = parsed.searchParams.get('ParentId');
    const items = parent ? children[parent] ?? [] : boxSets;
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({Items: items}),
    };
  }) as unknown as typeof fetch;
  return calls;
};

const next = (id: string) =>
  nextInCollection('http://example.test', 't', 'u', id);

describe('nextInCollection', () => {
  beforeEach(() => resetCollectionCache());

  it('walks the smallest collection holding the film', async () => {
    const big = [film('x'), ...films('big', 39)];
    mockFetch([{Id: 'big'}, {Id: 'small'}], {
      big,
      small: [film('x'), film('y'), film('z')],
    });
    expect(await next('x')).toBe('y');
  });

  it('reads the films in release order, ascending', async () => {
    const calls = mockFetch([{Id: 'small'}], {
      small: [film('x'), film('y')],
    });
    await next('x');
    const read = new URL(calls[calls.length - 1]).searchParams;
    expect(read.get('ParentId')).toBe('small');
    expect(read.get('SortBy')).toBe('PremiereDate,ProductionYear,SortName');
    expect(read.get('SortOrder')).toBe('Ascending');
  });

  it('two collections of the same size: the first by name wins', async () => {
    mockFetch([{Id: 'first'}, {Id: 'second'}], {
      first: [film('x'), film('a1'), film('a2')],
      second: [film('x'), film('b1'), film('b2')],
    });
    expect(await next('x')).toBe('a1');
  });

  it('the last film has no next', async () => {
    mockFetch([{Id: 'small'}], {small: [film('x'), film('y'), film('z')]});
    expect(await next('z')).toBeNull();
  });

  it('skips a film the server has no file for', async () => {
    mockFetch([{Id: 'small'}], {
      small: [film('x'), film('y', {LocationType: 'Virtual'}), film('z')],
    });
    expect(await next('x')).toBe('z');
  });

  it('a film in no collection has no next', async () => {
    mockFetch([{Id: 'small'}], {small: [film('x'), film('y')]});
    expect(await next('q')).toBeNull();
  });

  it('more than 500 box sets gives up', async () => {
    mockFetch(
      Array.from({length: 501}, (_, i) => ({Id: `b${i}`})),
      {},
    );
    expect(await next('x')).toBeNull();
  });

  it('a failed request is no next, not a throw', async () => {
    global.fetch = jest.fn(async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    expect(await next('x')).toBeNull();
  });

  it('the box-set list is read once', async () => {
    const calls = mockFetch([{Id: 'small'}], {
      small: [film('x'), film('y'), film('z')],
    });
    await next('x');
    await next('y');
    const lists = calls.filter((url) =>
      url.includes('IncludeItemTypes=BoxSet'),
    );
    expect(lists).toHaveLength(1);
  });
});
