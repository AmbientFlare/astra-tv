/** Which visible libraries get their own "Latest in ..." Home row. */
import type {JellyfinLibrary} from '../../services/jellyfin';
import {t} from '../../i18n';

/** These have dedicated routes and do not have a useful latest-item view. */
const EXCLUDED_COLLECTION_TYPES = ['livetv', 'playlists'];

export const isExcludedFromLibraryRows = (library: JellyfinLibrary) =>
  EXCLUDED_COLLECTION_TYPES.includes(library.type?.toLowerCase() ?? '');

export interface ExtraLibraryRow {
  /** React key and the library id the row loads from. */
  libraryId: string;
  title: string;
}

/**
 * A checked Home library gets a named row, including movie and show
 * libraries. Hidden libraries are filtered by the caller before this runs.
 * Keep the server's order and collapse duplicate library records by id.
 */
export const selectExtraLibraryRows = (
  libraries: JellyfinLibrary[],
  musicEnabled = true,
): ExtraLibraryRow[] => {
  const seen = new Set<string>();
  return libraries.flatMap((library) => {
    const type = library.type?.toLowerCase() ?? '';
    if (
      !library.id ||
      seen.has(library.id) ||
      isExcludedFromLibraryRows(library) ||
      (!musicEnabled && type === 'music')
    ) {
      return [];
    }
    seen.add(library.id);
    return [
      {
        libraryId: library.id,
        title: t('home.latestIn', {name: library.name}),
      },
    ];
  });
};
