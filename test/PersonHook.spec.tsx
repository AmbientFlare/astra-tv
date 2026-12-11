import {act, renderHook} from '@testing-library/react-native';

import {usePerson} from '../src/screens/PersonDetailScreen/usePerson';
import {
  getItemsByPerson,
  getPerson,
  refreshPerson,
} from '../src/services/jellyfin';
import type {
  JellyfinLibrary,
  JellyfinMediaItem,
  JellyfinPerson,
} from '../src/services/jellyfin/types';
import type {ServerProfile} from '../src/services/storage';

jest.mock('../src/services/jellyfin', () => ({
  getItemsByPerson: jest.fn(),
  getPerson: jest.fn(),
  refreshPerson: jest.fn(),
}));

const profile = {
  accessToken: 'token',
  serverUrl: 'https://media.example.com',
  userId: 'user-1',
} as ServerProfile;

const libraries: JellyfinLibrary[] = [
  {id: 'lib-a', name: 'Films', type: 'movies'},
  {id: 'lib-b', name: 'Hidden', type: 'movies'},
];

const person = (extra: Partial<JellyfinPerson> = {}): JellyfinPerson => ({
  hasImage: false,
  id: 'p1',
  name: 'Ada Example',
  ...extra,
});

const title = (id: string, extra: Partial<JellyfinMediaItem> = {}) =>
  ({id, name: `Title ${id}`, type: 'Movie', ...extra} as JellyfinMediaItem);

const mockPerson = getPerson as jest.Mock;
const mockTitles = getItemsByPerson as jest.Mock;
const mockRefresh = refreshPerson as jest.Mock;

const render = (hidden: string[] = []) =>
  renderHook(() =>
    usePerson({
      hiddenLibraryIds: hidden,
      libraries,
      personId: 'p1',
      personName: 'Ada Example',
      serverProfile: profile,
    }),
  );

const flush = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
};

describe('usePerson', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockPerson.mockReset();
    mockTitles.mockReset();
    mockRefresh.mockReset();
    mockRefresh.mockResolvedValue(undefined);
    mockTitles.mockResolvedValue([]);
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('empty bio and photo trigger one refresh and one reload', async () => {
    mockPerson
      .mockResolvedValueOnce(person())
      .mockResolvedValueOnce(person({overview: 'A bio.', hasImage: true}));
    const hook = render();
    await flush();
    expect(hook.result.current.state).toBe('ready');
    expect(mockRefresh).toHaveBeenCalledTimes(1);
    expect(mockRefresh).toHaveBeenCalledWith(
      profile.serverUrl,
      profile.accessToken,
      'p1',
    );
    expect(mockPerson).toHaveBeenCalledTimes(1);

    await act(async () => {
      jest.advanceTimersByTime(3999);
    });
    expect(mockPerson).toHaveBeenCalledTimes(1);
    await act(async () => {
      jest.advanceTimersByTime(1);
    });
    await flush();
    expect(mockPerson).toHaveBeenCalledTimes(2);
    expect(hook.result.current.person?.overview).toBe('A bio.');

    await act(async () => {
      jest.advanceTimersByTime(20000);
    });
    expect(mockRefresh).toHaveBeenCalledTimes(1);
    expect(mockPerson).toHaveBeenCalledTimes(2);
  });

  it('does not refresh a person who already has a bio', async () => {
    mockPerson.mockResolvedValue(person({overview: 'A bio.'}));
    render();
    await flush();
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it('refresh failure is silent', async () => {
    mockPerson.mockResolvedValue(person());
    mockRefresh.mockRejectedValue(new Error('nope'));
    const hook = render();
    await flush();
    await act(async () => {
      jest.advanceTimersByTime(10000);
    });
    await flush();
    expect(hook.result.current.state).toBe('ready');
    expect(hook.result.current.person?.name).toBe('Ada Example');
  });

  it('unmounting before the reload updates nothing', async () => {
    mockPerson.mockResolvedValue(person());
    const hook = render();
    await flush();
    expect(mockRefresh).toHaveBeenCalledTimes(1);
    const before = jest.getTimerCount();
    hook.unmount();
    // The wait timer is cleared; any other timer belongs to the test renderer.
    expect(jest.getTimerCount()).toBe(before - 1);
    await act(async () => {
      jest.advanceTimersByTime(10000);
    });
    expect(mockPerson).toHaveBeenCalledTimes(1);
  });

  it('reports an error and retries', async () => {
    mockPerson.mockRejectedValueOnce(new Error('down'));
    const hook = render();
    await flush();
    expect(hook.result.current.state).toBe('error');
    mockPerson.mockResolvedValue(person({overview: 'Back.'}));
    await act(async () => {
      hook.result.current.retry();
    });
    await flush();
    expect(hook.result.current.state).toBe('ready');
  });

  it('waits for the library list before asking for titles when one is hidden', async () => {
    mockPerson.mockResolvedValue(person({overview: 'A bio.'}));
    const hidden = ['lib-b'];
    const hook = renderHook(
      ({known}: {known: JellyfinLibrary[]}) =>
        usePerson({
          hiddenLibraryIds: hidden,
          libraries: known,
          personId: 'p1',
          personName: 'Ada Example',
          serverProfile: profile,
        }),
      {initialProps: {known: [] as JellyfinLibrary[]}},
    );
    await flush();
    expect(mockTitles).not.toHaveBeenCalled();
    expect(hook.result.current.state).toBe('loading');

    hook.rerender({known: libraries});
    await flush();
    expect(mockTitles.mock.calls.map((call) => call[4])).toEqual(['lib-a']);
    expect(hook.result.current.state).toBe('ready');
  });

  it('an older, slower load never overwrites a newer one', async () => {
    mockPerson.mockResolvedValue(person({overview: 'x'}));
    let releaseOld: (items: JellyfinMediaItem[]) => void = () => undefined;
    mockTitles
      .mockReturnValueOnce(
        new Promise<JellyfinMediaItem[]>((resolve) => {
          releaseOld = resolve;
        }),
      )
      .mockResolvedValue([title('visible')]);
    const none: string[] = [];
    const hidden = ['lib-b'];
    const hook = renderHook(
      ({hiddenIds}: {hiddenIds: string[]}) =>
        usePerson({
          hiddenLibraryIds: hiddenIds,
          libraries,
          personId: 'p1',
          personName: 'Ada Example',
          serverProfile: profile,
        }),
      {initialProps: {hiddenIds: none}},
    );
    await flush();

    // A library is hidden while the first, unscoped load is still out.
    hook.rerender({hiddenIds: hidden});
    await flush();
    expect(hook.result.current.titles.map((t) => t.id)).toEqual(['visible']);

    await act(async () => releaseOld([title('visible'), title('secret')]));
    await flush();
    expect(hook.result.current.titles.map((t) => t.id)).toEqual(['visible']);
    expect(hook.result.current.state).toBe('ready');
  });

  it('a retry is not undone by the load it replaced', async () => {
    let failOld: (error: Error) => void = () => undefined;
    mockPerson
      .mockReturnValueOnce(
        new Promise<JellyfinPerson>((_resolve, reject) => {
          failOld = reject;
        }),
      )
      .mockResolvedValue(person({overview: 'Back.'}));
    const hook = render();
    await flush();
    await act(async () => {
      hook.result.current.retry();
    });
    await flush();
    expect(hook.result.current.state).toBe('ready');

    await act(async () => failOld(new Error('down')));
    await flush();
    expect(hook.result.current.state).toBe('ready');
  });

  it('hidden-library titles are left out', async () => {
    mockPerson.mockResolvedValue(person({overview: 'x'}));
    mockTitles.mockImplementation(async (_s, _t, _u, _p, parentId?: string) =>
      parentId === 'lib-a' ? [title('visible')] : [title('secret')],
    );
    const hook = render(['lib-b']);
    await flush();
    expect(mockTitles).toHaveBeenCalledTimes(1);
    expect(mockTitles.mock.calls[0][4]).toBe('lib-a');
    expect(hook.result.current.titles.map((t) => t.id)).toEqual(['visible']);
  });

  it('episodes of one series appear as that series once', async () => {
    mockPerson.mockResolvedValue(person({overview: 'x'}));
    mockTitles.mockResolvedValue([
      title('e1', {type: 'Episode', seriesId: 's1', seriesName: 'Show One'}),
      title('s1', {type: 'Series', name: 'Show One'}),
      title('e2', {type: 'Episode', seriesId: 's1', seriesName: 'Show One'}),
      title('e3', {
        type: 'Episode',
        seriesId: 's2',
        seriesName: 'Show Two',
        seriesPosterUrl: 'https://media.example.com/s2.jpg',
      }),
      title('e4', {type: 'Episode', seriesId: 's2', seriesName: 'Show Two'}),
    ]);
    const hook = render();
    await flush();
    const titles = hook.result.current.titles;
    expect(titles.map((t) => t.id).sort()).toEqual(['s1', 's2']);
    const standIn = titles.find((t) => t.id === 's2');
    expect(standIn).toMatchObject({
      type: 'Series',
      name: 'Show Two',
      imageUrl: 'https://media.example.com/s2.jpg',
    });
  });

  it("a series' copy from another server shows once", async () => {
    mockPerson.mockResolvedValue(person({overview: 'x'}));
    const remote = (id: string, seriesId: string, seriesName: string) =>
      title(id, {
        type: 'Episode',
        seriesId,
        seriesName,
        locationType: 'Remote',
      });
    mockTitles.mockResolvedValue([
      // The copy's episode comes before the server's own series.
      remote('r1', 'copy-s1', 'Show One'),
      title('e1', {type: 'Episode', seriesId: 's1', seriesName: 'Show One'}),
      title('s1', {type: 'Series', name: 'Show One'}),
      remote('r2', 'copy-s1', 'Show One'),
      // Two copies of a series the server did not return.
      title('e3', {type: 'Episode', seriesId: 's3', seriesName: 'Show Three'}),
      remote('r3', 'copy-s3', ' show  three '),
    ]);
    const hook = render();
    await flush();
    const titles = hook.result.current.titles;
    expect(titles.map((t) => t.name).sort()).toEqual([
      'Show One',
      'Show Three',
    ]);
    expect(titles.find((t) => t.name === 'Show One')?.id).toBe('s1');
  });

  it('orders newest first by premiere date, else production year', async () => {
    mockPerson.mockResolvedValue(person({overview: 'x'}));
    mockTitles.mockResolvedValue([
      title('old', {premiereDate: '1999-05-01T00:00:00Z'}),
      title('year2010', {productionYear: 2010}),
      title('new', {premiereDate: '2020-01-01T00:00:00Z'}),
    ]);
    const hook = render();
    await flush();
    expect(hook.result.current.titles.map((t) => t.id)).toEqual([
      'new',
      'year2010',
      'old',
    ]);
  });
});
