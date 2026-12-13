import {t} from '../i18n';
import {visibleLibraries} from '../services/jellyfin/libraryScope';
import type {JellyfinLibrary} from '../services/jellyfin/types';

export type RailIcon =
  | 'profile'
  | 'home'
  | 'search'
  | 'heart'
  | 'genres'
  | 'live'
  | 'music'
  | 'people'
  | 'libraries'
  | 'settings';

export interface RailItem {
  id: string;
  label: string;
  /** Children of a fold-out are text only. */
  icon?: RailIcon;
  group: 'main' | 'bottom';
  /** The fold-out this item sits under; drawn only while it is open. */
  parent?: string;
}

export interface RailInputs {
  profileName: string;
  libraries: JellyfinLibrary[];
  /** Library ids in the viewer's chosen order. */
  order: string[];
  /** Library ids the viewer hid in Astra. */
  hidden: string[];
  hasLiveTv: boolean;
  musicVisible: boolean;
}

/**
 * Collection types never listed under Libraries: Music has its own item,
 * playlists are a Music tab and live TV has its own item.
 */
const OWN_ENTRY = new Set(['livetv', 'music', 'playlists']);

/** Music shows only while a music library is left visible. */
export const hasVisibleMusic = (
  libraries: JellyfinLibrary[],
  hidden: readonly string[],
): boolean =>
  visibleLibraries(libraries, hidden).some(
    (library) => library.type?.toLowerCase() === 'music',
  );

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

/** The menu's destinations, top to bottom; library children follow Libraries. */
export const buildRailItems = (input: RailInputs): RailItem[] => {
  const libraries = orderLibraries(
    visibleLibraries(input.libraries, input.hidden),
    input.order,
  ).filter((library) => !OWN_ENTRY.has(library.type?.toLowerCase() ?? ''));

  const main = (id: string, label: string, icon: RailIcon): RailItem => ({
    id,
    label,
    icon,
    group: 'main',
  });
  const items: RailItem[] = [
    main('profile', input.profileName, 'profile'),
    main('home', t('home.home'), 'home'),
    main('search', t('search.title'), 'search'),
    main('favorites', t('nav.favorites'), 'heart'),
    // One item: the genres themselves are tiles on its page.
    main('genres', t('nav.genres'), 'genres'),
  ];
  if (input.hasLiveTv) {
    items.push(main('liveTv', t('nav.liveTv'), 'live'));
  }
  if (input.musicVisible) {
    items.push(main('music', t('nav.music'), 'music'));
  }
  items.push(
    main('watchTogether', t('nav.watchTogether'), 'people'),
    main('libraries', t('nav.libraries'), 'libraries'),
    ...libraries.map(
      (library): RailItem => ({
        id: `lib:${library.id}`,
        label: library.name,
        group: 'main',
        parent: 'libraries',
      }),
    ),
    {
      id: 'settings',
      label: t('home.settings'),
      icon: 'settings',
      group: 'bottom',
    },
  );
  return items;
};
