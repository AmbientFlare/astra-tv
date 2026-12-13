/**
 * The play order a film is picked from on a library page: the films after it,
 * and more pages as the player runs out, so Next follows the page's order.
 */
import {
  createPageSource,
  libraryPlayOrder,
  playOrderFrom,
} from '../src/screens/LibraryScreen/playOrder';
import {LIBRARY_PAGE_SIZE} from '../src/screens/LibraryScreen/libraryScope';
import type {JellyfinMediaItem} from '../src/services/jellyfin';

const make = (
  id: string,
  type: string,
  extra: Partial<JellyfinMediaItem> = {},
) => ({id, name: `Sample ${id}`, type, ...extra} as JellyfinMediaItem);
const film = (n: number) =>
  make(`film-${n}`, 'Movie', {name: `Sample Film ${n}`});
const show = make('show-1', 'Series', {name: 'Sample Show'});
const folder = make('folder-1', 'Folder');
const boxSet = make('box-1', 'BoxSet');

const fakePage = (items: JellyfinMediaItem[], total: number) => ({
  page: {items, totalRecordCount: total},
  cursors: null,
});

describe('playOrderFrom', () => {
  it('starts at the picked film and keeps later films in order', () => {
    const items = [film(1), show, film(2), folder, boxSet, film(3)];
    expect(playOrderFrom(items, 0)).toEqual(['film-1', 'film-2', 'film-3']);
    expect(playOrderFrom(items, 2)).toEqual(['film-2', 'film-3']);
  });

  it('drops a repeated id', () => {
    expect(playOrderFrom([film(1), film(2), film(1), film(3)], 0)).toEqual([
      'film-1',
      'film-2',
      'film-3',
    ]);
  });

  it('skips virtual items', () => {
    const missing = make('film-9', 'Movie', {locationType: 'Virtual'});
    expect(playOrderFrom([film(1), missing, film(2)], 0)).toEqual([
      'film-1',
      'film-2',
    ]);
  });
});

describe('libraryPlayOrder', () => {
  const fetchPage = jest.fn();
  const base = {
    fetchPage,
    query: {} as never,
    cursors: null,
    nextStart: 2,
  };

  it('a random sort is the picked film alone, with no source', () => {
    expect(
      libraryPlayOrder({
        ...base,
        items: [film(1), film(2)],
        index: 0,
        sort: 'random',
      }),
    ).toEqual({ids: [film(1).id]});
  });

  it('a picked series has no order even under random', () => {
    expect(
      libraryPlayOrder({
        ...base,
        items: [show, film(1)],
        index: 0,
        sort: 'random',
      }),
    ).toBeUndefined();
  });

  it('has no order for a picked series', () => {
    expect(
      libraryPlayOrder({
        ...base,
        items: [show, film(1)],
        index: 0,
        sort: 'name',
      }),
    ).toBeUndefined();
  });

  it('has ids and a source for a picked film', () => {
    const order = libraryPlayOrder({
      ...base,
      items: [film(1), film(2)],
      index: 0,
      sort: 'name',
    });
    expect(order?.ids).toEqual(['film-1', 'film-2']);
    expect(order?.source).toBeDefined();
  });
});

describe('createPageSource', () => {
  it('reads on past a page without films, then returns [] at the end', async () => {
    const fetchPage = jest
      .fn()
      .mockResolvedValueOnce(fakePage([show, folder], 104))
      .mockResolvedValueOnce(fakePage([film(5), film(6)], 104));
    const source = createPageSource(fetchPage, {} as never, 100, null);

    expect(await source.next()).toEqual(['film-5', 'film-6']);
    expect(fetchPage.mock.calls[0][0]).toMatchObject({
      startIndex: 100,
      limit: LIBRARY_PAGE_SIZE,
    });
    expect(fetchPage.mock.calls[1][0]).toMatchObject({startIndex: 102});
    expect(fetchPage.mock.calls[0][1]).toBe(false);

    expect(await source.next()).toEqual([]);
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });

  it('returns [] at once when the screen had loaded everything', async () => {
    const fetchPage = jest.fn();
    const source = createPageSource(fetchPage, {} as never, 3, null, [], 3);
    expect(await source.next()).toEqual([]);
    expect(fetchPage).not.toHaveBeenCalled();
  });

  it('does not hand back a film already in the loaded order', async () => {
    const fetchPage = jest
      .fn()
      .mockResolvedValueOnce(
        fakePage([make('b', 'Movie'), make('c', 'Movie')], 10),
      );
    const source = createPageSource(fetchPage, {} as never, 2, null, [
      'a',
      'b',
    ]);
    expect(await source.next()).toEqual(['c']);
  });

  it('rejects when a read fails and retries the same page next time', async () => {
    const cursors = {L1: {next: 5, total: 50}};
    const fetchPage = jest
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(fakePage([film(7)], 50));
    const source = createPageSource(fetchPage, {} as never, 5, cursors);
    await expect(source.next()).rejects.toThrow('offline');
    expect(await source.next()).toEqual(['film-7']);
    expect(fetchPage.mock.calls[1][0]).toEqual(fetchPage.mock.calls[0][0]);
    expect(fetchPage.mock.calls[0][0]).toMatchObject({startIndex: 5});
    expect(fetchPage.mock.calls[1][2]).toBe(cursors);
  });

  it('skips ids it already returned and keeps its own cursors', async () => {
    const first = {L1: {next: 100, total: 300}};
    const second = {L1: {next: 200, total: 300}};
    const fetchPage = jest
      .fn()
      .mockResolvedValueOnce({
        page: {items: [film(1), film(2)], totalRecordCount: 300},
        cursors: first,
      })
      .mockResolvedValueOnce({
        page: {items: [film(2), film(3)], totalRecordCount: 300},
        cursors: second,
      });
    const start = {L1: {next: 0, total: 300}};
    const source = createPageSource(fetchPage, {} as never, 0, start);
    expect(await source.next()).toEqual(['film-1', 'film-2']);
    expect(await source.next()).toEqual(['film-3']);
    expect(fetchPage.mock.calls[0][2]).toBe(start);
    expect(fetchPage.mock.calls[1][2]).toBe(first);
  });

  it('keeps every id it read after the loaded order, in grid order', async () => {
    const fetchPage = jest
      .fn()
      .mockResolvedValueOnce(fakePage([film(3), show, film(4)], 10))
      .mockResolvedValueOnce(fakePage([film(5)], 10));
    const source = createPageSource(fetchPage, {} as never, 2, null, [
      'film-1',
      'film-2',
    ]);
    expect(source.known()).toEqual(['film-1', 'film-2']);
    await source.next();
    await source.next();
    expect(source.known()).toEqual([
      'film-1',
      'film-2',
      'film-3',
      'film-4',
      'film-5',
    ]);
  });

  it('answers two asks at once with one read', async () => {
    const fetchPage = jest.fn().mockResolvedValueOnce(fakePage([film(3)], 10));
    const source = createPageSource(fetchPage, {} as never, 2, null, [
      'film-1',
    ]);
    const [first, second] = await Promise.all([source.next(), source.next()]);
    expect(first).toEqual(['film-3']);
    expect(second).toEqual(['film-3']);
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it('reads at most three pages per ask, then carries on from there', async () => {
    const fetchPage = jest
      .fn()
      .mockResolvedValueOnce(fakePage([show], 100))
      .mockResolvedValueOnce(fakePage([folder], 100))
      .mockResolvedValueOnce(fakePage([boxSet], 100))
      .mockResolvedValueOnce(fakePage([film(9)], 100));
    const source = createPageSource(fetchPage, {} as never, 0, null);
    expect(await source.next()).toEqual([]);
    expect(fetchPage).toHaveBeenCalledTimes(3);
    expect(await source.next()).toEqual(['film-9']);
    expect(fetchPage.mock.calls[3][0]).toMatchObject({startIndex: 3});
  });

  it('restart does nothing', async () => {
    const fetchPage = jest.fn().mockResolvedValue(fakePage([film(1)], 1));
    const source = createPageSource(fetchPage, {} as never, 0, null);
    expect(await source.next()).toEqual(['film-1']);
    source.restart();
    expect(await source.next()).toEqual([]);
  });
});
