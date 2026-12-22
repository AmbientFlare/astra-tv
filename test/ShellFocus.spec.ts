import {railIdForRoute, routeForRailItem} from '../src/navigation/shellFocus';

describe('routeForRailItem', () => {
  it('opens a library by its id', () => {
    expect(routeForRailItem('lib:abc')).toEqual({
      name: 'library',
      params: {libraryId: 'abc'},
    });
  });

  it.each([
    ['home', {name: 'home'}],
    ['search', {name: 'search'}],
    ['favorites', {name: 'library', params: {scope: 'favorites'}}],
    ['genres', {name: 'genres'}],
    ['liveTv', {name: 'liveTv'}],
    ['music', {name: 'music', params: {tab: 'artists'}}],
    ['watchTogether', {name: 'settings', params: {page: 'syncPlay'}}],
    ['libraries', {name: 'none'}],
    ['profile', {name: 'profileSwitcher'}],
    ['settings', {name: 'settings'}],
  ])('maps %s to its entry point', (id, route) => {
    expect(routeForRailItem(id)).toEqual(route);
  });

  it('no longer knows Tailscale or Playlists', () => {
    expect(routeForRailItem('tailscale')).toEqual({name: 'home'});
    expect(routeForRailItem('playlists')).toEqual({name: 'home'});
  });

  it('falls back to Home for an id it does not know', () => {
    expect(routeForRailItem('nope')).toEqual({name: 'home'});
  });
});

describe('railIdForRoute', () => {
  it('marks the library, or Favorites for the favorites view', () => {
    expect(railIdForRoute('library', {libraryId: 'abc'})).toBe('lib:abc');
    expect(railIdForRoute('library', {scope: 'favorites'})).toBe('favorites');
  });

  it("marks Genres on the Genres page and on a genre's grid", () => {
    expect(railIdForRoute('genres')).toBe('genres');
    expect(railIdForRoute('library', {scope: 'genres'})).toBe('genres');
  });

  it('marks Music for every Music tab', () => {
    expect(railIdForRoute('music', {tab: 'playlists'})).toBe('music');
  });

  it('marks Watch Together on the SyncPlay page', () => {
    expect(railIdForRoute('settings', {page: 'syncPlay'})).toBe(
      'watchTogether',
    );
    expect(railIdForRoute('settings')).toBe('settings');
  });
});
