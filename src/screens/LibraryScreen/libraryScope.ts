import {useCallback, useMemo, useRef} from 'react';
import {
  getItemsPage,
  JellyfinLibrary,
  JellyfinMediaItem,
  JellyfinSortBy,
} from '../../services/jellyfin';
import {
  newestFirst,
  scopeParentIds,
} from '../../services/jellyfin/libraryScope';
import type {GetItemsOptions} from '../../services/jellyfin/types';
import type {ServerProfile} from '../../services/storage';
import {
  pageAcrossLibraries,
  type LibraryScope,
  type ScopeCursors,
} from './libraryQuery';

/**
 * Items per library request. Asking for a whole library at once meant one
 * multi-megabyte response for a big collection, and parsing it on the JS
 * thread was long enough for the system to kill the app as unresponsive.
 */
export const LIBRARY_PAGE_SIZE = 100;

/**
 * What a library grid asks the server for. Movie and TV libraries are searched
 * through every folder for their movies or series, the way Jellyfin's own
 * apps do: a library whose files sit in plain subfolders has only folders at
 * its top level, so a top-level-only search showed a handful of its films.
 * A view whose CollectionType we do not recognise is browsed at its top
 * level with no type filter, so whatever the server chose to put there is
 * what the grid shows.
 */
export const libraryBrowseScope = (libraryType?: string) =>
  libraryType === 'tvshows'
    ? {includeItemTypes: 'Series', recursive: true}
    : libraryType === 'movies'
    ? {includeItemTypes: 'Movie', recursive: true}
    : {includeItemTypes: null, recursive: false};

/**
 * Collection types whose own items are never movies or shows: a
 * cross-library view does not ask them.
 */
const NOT_IN_SCOPE = new Set([
  'boxsets',
  'books',
  'livetv',
  'music',
  'musicvideos',
  'photos',
  'playlists',
]);

/**
 * The libraries a cross-library view of movies and shows asks one by one,
 * or null when nothing is hidden and one request without a parent covers
 * every library.
 */
export const videoScopeParentIds = (
  libraries: JellyfinLibrary[],
  hiddenLibraryIds: readonly string[],
): string[] | null => {
  const ids = scopeParentIds(libraries, hiddenLibraryIds);
  return ids === null
    ? null
    : ids.filter((id) => {
        const type = libraries.find((library) => library.id === id)?.type;
        return !NOT_IN_SCOPE.has(type?.toLowerCase() ?? '');
      });
};

/**
 * How a page merged from several libraries is ordered. The server orders
 * each library's share; this puts the shares in one order for the sorts the
 * page carries the field for. Others keep each library's order.
 */
const scopeCompare = (
  sortBy: JellyfinSortBy | undefined,
  descending: boolean | undefined,
): ((a: JellyfinMediaItem, b: JellyfinMediaItem) => number) | undefined => {
  const sign = descending ? -1 : 1;
  if (sortBy === 'name') {
    return (a, b) =>
      sign * a.name.localeCompare(b.name, undefined, {sensitivity: 'base'});
  }
  if (sortBy === 'dateAdded') {
    return (a, b) => -sign * newestFirst(a, b);
  }
  return undefined;
};

interface Options {
  serverProfile: ServerProfile;
  libraryId?: string;
  libraryType?: string;
  scope?: LibraryScope;
  libraries: JellyfinLibrary[];
  hiddenLibraryIds: string[];
  /** Where each library of a split view has been read to, if restored. */
  restoredCursors: ScopeCursors | null;
}

/**
 * Where the grid reads from: this view's library, every library at once, or
 * the visible libraries merged. `cursorsRef` holds a split view's read
 * positions; the caller keeps the ones a page returns only when the page is
 * still the current list's.
 */
export const useLibraryScope = ({
  serverProfile,
  libraryId,
  libraryType,
  scope,
  libraries,
  hiddenLibraryIds,
  restoredCursors,
}: Options) => {
  const cursorsRef = useRef<ScopeCursors | null>(restoredCursors);

  // Strings, not the arrays: the navigator builds the scope and its inputs
  // fresh on every render, and a load must not rerun for an equal one.
  const scopeTypes = scope ? scope.itemTypes.join(',') : null;
  const librariesKey = libraries
    .map(({id, type}) => `${id}:${type ?? ''}`)
    .join('|');
  const hiddenKey = hiddenLibraryIds.join(',');
  const scopeParentsKey = useMemo(() => {
    if (scopeTypes === null) {
      return null;
    }
    const ids = videoScopeParentIds(libraries, hiddenLibraryIds);
    return ids === null ? null : ids.join(',');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeTypes, librariesKey, hiddenKey]);
  const scopeParents = useMemo(
    () =>
      scopeParentsKey === null
        ? null
        : scopeParentsKey
        ? scopeParentsKey.split(',')
        : [],
    [scopeParentsKey],
  );
  const browseScope = useMemo(
    () =>
      scopeTypes === null
        ? libraryBrowseScope(libraryType)
        : {includeItemTypes: scopeTypes, recursive: true},
    [libraryType, scopeTypes],
  );

  /**
   * One page of whatever this view shows: its library, every library at once,
   * or -- when some are hidden -- each visible library's share merged.
   */
  const fetchPage = useCallback(
    async (
      options: GetItemsOptions,
      fresh: boolean,
      // Where a split view resumes, in place of the screen's own position;
      // a play order reads on without moving the grid's cursors.
      from?: ScopeCursors | null,
    ): Promise<{
      page: {items: JellyfinMediaItem[]; totalRecordCount: number};
      cursors: ScopeCursors | null;
    }> => {
      const query = {...options, ...browseScope};
      if (scopeParentsKey === null) {
        const page = await getItemsPage(
          serverProfile.serverUrl,
          serverProfile.accessToken,
          scopeTypes === null ? libraryId ?? '' : '',
          serverProfile.userId,
          query,
        );
        return {page, cursors: null};
      }
      return pageAcrossLibraries(
        scopeParents ?? [],
        (parentId, startIndex, limit) =>
          getItemsPage(
            serverProfile.serverUrl,
            serverProfile.accessToken,
            parentId,
            serverProfile.userId,
            {...query, startIndex, limit},
          ),
        fresh ? null : from !== undefined ? from : cursorsRef.current,
        options.limit ?? LIBRARY_PAGE_SIZE,
        scopeCompare(options.sortBy, options.sortDescending),
      );
    },
    [
      browseScope,
      libraryId,
      scopeParents,
      scopeParentsKey,
      scopeTypes,
      serverProfile,
    ],
  );

  return {browseScope, cursorsRef, fetchPage, scopeParents};
};
