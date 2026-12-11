/**
 * Where each menu destination goes. Names are the routes in
 * navigation/index.tsx; 'profileSwitcher' opens the switcher over the
 * current screen instead of replacing it, and 'none' is handled inside the
 * menu itself (the Libraries fold-out).
 */
export type ShellRoute =
  | {
      name:
        | 'home'
        | 'search'
        | 'liveTv'
        | 'genres'
        | 'profileSwitcher'
        | 'none';
    }
  | {name: 'library'; params: {libraryId: string} | {scope: 'favorites'}}
  | {name: 'music'; params: {tab: 'artists' | 'playlists'}}
  | {name: 'settings'; params?: {page: 'tailscale' | 'syncPlay'}};

const FIXED: Partial<Record<string, ShellRoute>> = {
  home: {name: 'home'},
  search: {name: 'search'},
  favorites: {name: 'library', params: {scope: 'favorites'}},
  genres: {name: 'genres'},
  liveTv: {name: 'liveTv'},
  music: {name: 'music', params: {tab: 'artists'}},
  watchTogether: {name: 'settings', params: {page: 'syncPlay'}},
  libraries: {name: 'none'},
  profile: {name: 'profileSwitcher'},
  settings: {name: 'settings'},
};

export const routeForRailItem = (id: string): ShellRoute => {
  if (id.startsWith('lib:')) {
    return {name: 'library', params: {libraryId: id.slice(4)}};
  }
  const route = Object.prototype.hasOwnProperty.call(FIXED, id)
    ? FIXED[id]
    : undefined;
  return route ?? {name: 'home'};
};

/** The menu item a route belongs to, so the menu can mark it active. */
export const railIdForRoute = (
  route: string,
  params?: {libraryId?: string; scope?: string; tab?: string; page?: string},
): string => {
  switch (route) {
    case 'library':
      if (params?.scope === 'favorites' || params?.scope === 'genres') {
        return params.scope;
      }
      return params?.libraryId ? `lib:${params.libraryId}` : 'home';
    case 'music':
      return 'music';
    case 'settings':
      return params?.page === 'syncPlay' ? 'watchTogether' : 'settings';
    case 'search':
    case 'liveTv':
    case 'genres':
      return route;
    default:
      return 'home';
  }
};
