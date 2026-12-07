/**
 * Where each rail or top-bar destination goes. Names are the routes in
 * navigation/index.tsx; 'profileSwitcher' opens the switcher over the
 * current screen instead of replacing it.
 */
export type ShellRoute =
  | {name: 'home' | 'search' | 'liveTv' | 'profileSwitcher'}
  | {name: 'library'; params: {libraryId: string}}
  | {name: 'music'; params: {tab: 'artists' | 'playlists'}}
  | {name: 'settings'; params?: {page: 'tailscale'}};

const FIXED: Partial<Record<string, ShellRoute>> = {
  home: {name: 'home'},
  search: {name: 'search'},
  liveTv: {name: 'liveTv'},
  music: {name: 'music', params: {tab: 'artists'}},
  playlists: {name: 'music', params: {tab: 'playlists'}},
  profile: {name: 'profileSwitcher'},
  // Tailscale lives on the Settings screen's own stack.
  tailscale: {name: 'settings', params: {page: 'tailscale'}},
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

/** The rail item a route belongs to, so the rail can mark it active. */
export const railIdForRoute = (
  route: string,
  params?: {libraryId?: string; tab?: string},
): string => {
  switch (route) {
    case 'library':
      return params?.libraryId ? `lib:${params.libraryId}` : 'home';
    case 'music':
      return params?.tab === 'playlists' ? 'playlists' : 'music';
    case 'search':
    case 'liveTv':
    case 'settings':
      return route;
    default:
      return 'home';
  }
};
