import {t} from '../i18n';
import type {JellyfinLibrary} from '../services/jellyfin/types';

export type RailIcon =
  | 'profile'
  | 'home'
  | 'search'
  | 'movies'
  | 'tv'
  | 'collections'
  | 'folder'
  | 'live'
  | 'music'
  | 'playlist'
  | 'tailscale'
  | 'settings';

export interface RailItem {
  id: string;
  label: string;
  icon: RailIcon;
  group: 'main' | 'bottom';
  badge?: 'ok' | 'warn';
}

export interface RailInputs {
  profileName: string;
  libraries: JellyfinLibrary[];
  /** Library ids in the viewer's chosen order. */
  order: string[];
  /** Library ids the viewer hid from the rail. */
  hidden: string[];
  hasLiveTv: boolean;
  musicVisible: boolean;
  tailscale: 'off' | 'running' | 'connecting' | 'stopped';
}

/** Collection types that have their own rail entry, never a library one. */
const OWN_ENTRY = new Set(['livetv', 'music', 'playlists']);

const LIBRARY_ICONS: Record<string, RailIcon> = {
  movies: 'movies',
  tvshows: 'tv',
  boxsets: 'collections',
};

/** Libraries in the saved order; ones added since go at the end. */
const orderLibraries = (libraries: JellyfinLibrary[], order: string[]) => {
  const rank = new Map(order.map((id, index) => [id, index]));
  return libraries
    .map((library, index) => ({library, index}))
    .sort(
      (a, b) =>
        (rank.get(a.library.id) ?? order.length + a.index) -
        (rank.get(b.library.id) ?? order.length + b.index),
    )
    .map(({library}) => library);
};

/** The rail's destinations, top to bottom. */
export const buildRailItems = (input: RailInputs): RailItem[] => {
  const hidden = new Set(input.hidden);
  const libraries = orderLibraries(input.libraries, input.order).filter(
    (library) =>
      !hidden.has(library.id) &&
      !OWN_ENTRY.has(library.type?.toLowerCase() ?? ''),
  );

  const items: RailItem[] = [
    {id: 'profile', label: input.profileName, icon: 'profile', group: 'main'},
    {id: 'home', label: t('home.home'), icon: 'home', group: 'main'},
    {id: 'search', label: t('search.title'), icon: 'search', group: 'main'},
    ...libraries.map(
      (library): RailItem => ({
        id: `lib:${library.id}`,
        label: library.name,
        icon: LIBRARY_ICONS[library.type?.toLowerCase() ?? ''] ?? 'folder',
        group: 'main',
      }),
    ),
  ];
  if (input.hasLiveTv) {
    items.push({
      id: 'liveTv',
      label: t('nav.liveTv'),
      icon: 'live',
      group: 'main',
    });
  }
  if (input.musicVisible) {
    items.push(
      {id: 'music', label: t('nav.music'), icon: 'music', group: 'main'},
      {
        id: 'playlists',
        label: t('nav.playlists'),
        icon: 'playlist',
        group: 'main',
      },
    );
  }
  if (input.tailscale !== 'off') {
    items.push({
      id: 'tailscale',
      label: t('settings.tailscale'),
      icon: 'tailscale',
      group: 'bottom',
      badge: input.tailscale === 'running' ? 'ok' : 'warn',
    });
  }
  items.push({
    id: 'settings',
    label: t('home.settings'),
    icon: 'settings',
    group: 'bottom',
  });
  return items;
};
