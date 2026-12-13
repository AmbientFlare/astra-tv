import {buildRailItems, RailInputs} from '../src/navigation/railItems';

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
  tailscale: 'running',
  ...over,
});

const ids = (over?: Partial<RailInputs>) =>
  buildRailItems(input(over)).map((i) => i.id);

describe('buildRailItems', () => {
  it('lists the destinations in rail order', () => {
    expect(ids()).toEqual([
      'profile',
      'home',
      'search',
      'lib:m',
      'lib:t',
      'lib:b',
      'lib:h',
      'liveTv',
      'music',
      'playlists',
      'tailscale',
      'settings',
    ]);
    const groups = buildRailItems(input()).map((i) => i.group);
    expect(groups.slice(-2)).toEqual(['bottom', 'bottom']);
    expect(groups.slice(0, -2).every((g) => g === 'main')).toBe(true);
  });

  it('follows the saved library order, dropping unknown ids and appending new libraries', () => {
    expect(ids({order: ['h', 'gone', 't']}).slice(3, 7)).toEqual([
      'lib:h',
      'lib:t',
      'lib:m',
      'lib:b',
    ]);
  });

  it('leaves out hidden libraries', () => {
    expect(ids({hidden: ['t']})).not.toContain('lib:t');
  });

  it('drops Live TV when the server has none', () => {
    expect(ids({hasLiveTv: false})).not.toContain('liveTv');
    expect(ids()).not.toContain('lib:lt');
  });

  it('drops music and playlists when music is hidden', () => {
    const list = ids({musicVisible: false});
    expect(list).not.toContain('music');
    expect(list).not.toContain('playlists');
    expect(ids()).not.toContain('lib:mu');
    expect(ids()).not.toContain('lib:pl');
  });

  it('shows Tailscale with its state', () => {
    const badge = (tailscale: RailInputs['tailscale']) =>
      buildRailItems(input({tailscale})).find((i) => i.id === 'tailscale')
        ?.badge;
    expect(ids({tailscale: 'off'})).not.toContain('tailscale');
    expect(badge('running')).toBe('ok');
    expect(badge('connecting')).toBe('warn');
    expect(badge('stopped')).toBe('warn');
  });

  it('picks icons by collection type', () => {
    const icon = (id: string) =>
      buildRailItems(input()).find((i) => i.id === id)?.icon;
    expect(icon('lib:m')).toBe('movies');
    expect(icon('lib:t')).toBe('tv');
    expect(icon('lib:b')).toBe('collections');
    expect(icon('lib:h')).toBe('folder');
    expect(buildRailItems(input())[0]).toMatchObject({
      icon: 'profile',
      label: 'Viewer',
    });
  });
});
