import {
  buildRailItems,
  hasVisibleMusic,
  RailInputs,
} from '../src/navigation/railItems';

const input = (over: Partial<RailInputs> = {}): RailInputs => ({
  profileName: 'Viewer',
  libraries: [
    {id: 'm', name: 'Films', type: 'movies'},
    {id: 't', name: 'Shows', type: 'tvshows'},
    {id: 'b', name: 'Sets', type: 'boxsets'},
    {id: 'h', name: 'Home videos', type: 'homevideos'},
    {id: 'lt', name: 'Live', type: 'livetv'},
    {id: 'mu', name: 'Songs', type: 'music'},
    {id: 'pl', name: 'Lists', type: 'playlists'},
  ],
  order: [],
  hidden: [],
  hasLiveTv: true,
  musicVisible: true,
  ...over,
});

const ids = (over?: Partial<RailInputs>) =>
  buildRailItems(input(over)).map((i) => i.id);

describe('buildRailItems', () => {
  it('lists the destinations in menu order', () => {
    expect(ids()).toEqual([
      'profile',
      'home',
      'search',
      'favorites',
      'liveTv',
      'music',
      'watchTogether',
      'libraries',
      'lib:m',
      'lib:t',
      'lib:b',
      'lib:h',
      'settings',
    ]);
    const groups = buildRailItems(input()).map((i) => i.group);
    expect(groups.at(-1)).toBe('bottom');
    expect(groups.slice(0, -1).every((g) => g === 'main')).toBe(true);
  });

  it('drops Live TV when the server has none', () => {
    expect(ids({hasLiveTv: false})).not.toContain('liveTv');
  });

  it('drops Music when no music library is visible', () => {
    expect(ids({musicVisible: false})).not.toContain('music');
  });

  it('always offers Watch Together', () => {
    expect(ids({hasLiveTv: false, musicVisible: false})).toContain(
      'watchTogether',
    );
  });

  it('puts the libraries under Libraries in the saved order, skipping hidden and stale ids', () => {
    const children = buildRailItems(
      input({order: ['h', 'gone', 't'], hidden: ['b', 'stale']}),
    ).filter((i) => i.parent);
    expect(children.map((i) => i.id)).toEqual(['lib:h', 'lib:t', 'lib:m']);
    expect(children.every((i) => i.parent === 'libraries')).toBe(true);
    expect(children.every((i) => i.icon === undefined)).toBe(true);
  });

  it('does not repeat music, playlist or live TV libraries', () => {
    const list = ids();
    expect(list).not.toContain('lib:mu');
    expect(list).not.toContain('lib:pl');
    expect(list).not.toContain('lib:lt');
  });

  it('has no Tailscale or Playlists item', () => {
    expect(ids()).not.toContain('tailscale');
    expect(ids()).not.toContain('playlists');
  });

  it('gives the top items their icons', () => {
    const icon = (id: string) =>
      buildRailItems(input()).find((i) => i.id === id)?.icon;
    expect(icon('favorites')).toBe('heart');
    expect(icon('watchTogether')).toBe('people');
    expect(icon('libraries')).toBe('libraries');
    expect(buildRailItems(input())[0]).toMatchObject({
      icon: 'profile',
      label: 'Viewer',
    });
  });
});

describe('hasVisibleMusic', () => {
  const libraries = input().libraries;

  it('is true with a visible music library', () => {
    expect(hasVisibleMusic(libraries, [])).toBe(true);
  });

  it('is false when the only music library is hidden', () => {
    expect(hasVisibleMusic(libraries, ['mu'])).toBe(false);
  });
});
