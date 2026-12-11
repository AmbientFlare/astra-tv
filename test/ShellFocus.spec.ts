import {routeForRailItem} from '../src/navigation/shellFocus';

describe('routeForRailItem', () => {
  it('opens a library by its id', () => {
    expect(routeForRailItem('lib:abc')).toEqual({
      name: 'library',
      params: {libraryId: 'abc'},
    });
  });

  it('opens the Tailscale page inside Settings', () => {
    // Tailscale has no route of its own; Settings keeps it on its own stack.
    expect(routeForRailItem('tailscale')).toEqual({
      name: 'settings',
      params: {page: 'tailscale'},
    });
  });

  it.each([
    ['home', {name: 'home'}],
    ['search', {name: 'search'}],
    ['liveTv', {name: 'liveTv'}],
    ['music', {name: 'music', params: {tab: 'artists'}}],
    ['playlists', {name: 'music', params: {tab: 'playlists'}}],
    ['profile', {name: 'profileSwitcher'}],
    ['settings', {name: 'settings'}],
  ])('maps %s to its existing entry point', (id, route) => {
    expect(routeForRailItem(id)).toEqual(route);
  });

  it('falls back to Home for an id it does not know', () => {
    expect(routeForRailItem('nope')).toEqual({name: 'home'});
  });
});
