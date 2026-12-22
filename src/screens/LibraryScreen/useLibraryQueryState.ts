import {useMemo, useState} from 'react';
import {
  initialLibraryState,
  sameEntryState,
  type LibraryFilters,
  type LibrarySort,
  type LibraryView,
} from './libraryQuery';
import type {LibraryScreenProps} from './libraryScreenProps';
import {librarySessions, profileSessionKey} from './librarySessions';
import {useDebouncedValue} from './useDebouncedValue';

/** Pause after the last sort or filter change before the grid reloads. */
const QUERY_DEBOUNCE_MS = 300;

/**
 * The session a library page opens on, and its sort, filters and view: as
 * the panels show them, and `applied`, what the grid follows once the
 * changes stop.
 */
export const useLibraryQueryState = ({
  libraryId,
  scope,
  initialSort,
  initialFilters,
  serverProfile,
}: Pick<
  LibraryScreenProps,
  'libraryId' | 'scope' | 'initialSort' | 'initialFilters' | 'serverProfile'
>) => {
  // Populated when this library has been browsed already in this run of the
  // app; the screen then opens on the grid the user left instead of a
  // spinner. The cache key includes the server and user identity, so equal
  // library ids on different profiles never share a grid.
  //
  // An entry point that names a sort or filter the session was not left on
  // opens a new list: the remembered grid was ordered another way.
  const [entry] = useState(() => {
    const sessionId = profileSessionKey(serverProfile, libraryId, scope);
    const session = librarySessions.get(sessionId);
    const state = initialLibraryState(session, initialSort, initialFilters);
    return {
      state,
      session: session && sameEntryState(session, state) ? session : undefined,
      sessionId,
    };
  });
  const {sessionId} = entry;
  const restored = entry.session;

  // What the panels show, as it is changed. The grid follows once the changes
  // stop: see `applied`.
  const [sortBy, setSortBy] = useState<LibrarySort>(entry.state.sortBy);
  const [sortDescending, setSortDescending] = useState(
    entry.state.sortDescending,
  );
  const [libraryFilters, setLibraryFilters] = useState<LibraryFilters>(
    entry.state.filters,
  );
  const [view, setView] = useState<LibraryView>(restored?.view ?? 'posters');
  const query = useMemo(
    () => ({sortBy, sortDescending, filters: libraryFilters}),
    [sortBy, sortDescending, libraryFilters],
  );
  const applied = useDebouncedValue(query, QUERY_DEBOUNCE_MS);

  return {
    sessionId,
    restored,
    sortBy,
    setSortBy,
    sortDescending,
    setSortDescending,
    libraryFilters,
    setLibraryFilters,
    view,
    setView,
    applied,
  };
};
