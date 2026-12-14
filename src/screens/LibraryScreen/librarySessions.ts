import {useEffect} from 'react';
import type {JellyfinMediaItem, JellyfinSortBy} from '../../services/jellyfin';
import type {ServerProfile} from '../../services/storage';
import {onMemoryTrim} from '../../services/memoryTrim';
import {DETAIL_PREFETCH_RADIUS} from './useLibraryDetails';
import {
  sessionKey,
  type LibraryFilters,
  type LibraryScope,
  type LibraryView,
  type ScopeCursors,
} from './libraryQuery';

/**
 * What a library grid looked like when it was last left. The navigation stack
 * renders only the current route, so opening an item unmounts LibraryScreen
 * and every piece of its state goes with it -- which is why backing out used
 * to land on the first card at the top of the list. Holding the session here,
 * outside the component, lets the remount draw the same grid at the same
 * place with the same card focused, and refresh behind it rather than behind
 * a spinner.
 *
 * Module-level rather than persisted: this is where the user was a moment
 * ago, not a preference, and it should not outlive the app.
 */
export interface LibrarySession {
  items: JellyfinMediaItem[];
  /** Size of the whole library; `items` may hold only its first pages. */
  totalCount: number;
  itemDetails: Record<string, JellyfinMediaItem>;
  sortBy: JellyfinSortBy;
  sortDescending: boolean;
  filters: LibraryFilters;
  view: LibraryView;
  itemsStartIndex: number;
  nextPageStartIndex: number;
  /** The applied search, '' for none. */
  searchTerm: string;
  focusedIndex: number;
  /** How far each library of a split cross-library view had been read. */
  cursors: ScopeCursors | null;
}

/** Keyed by library id. A handful of libraries at most. */
export const librarySessions = new Map<string, LibrarySession>();

/** Profile scoped key; access tokens are deliberately never retained here. */
export const profileSessionKey = (
  profile: Pick<ServerProfile, 'id' | 'serverUrl' | 'userId'>,
  libraryId?: string,
  scope?: LibraryScope,
): string =>
  JSON.stringify([
    profile.id,
    profile.serverUrl,
    profile.userId,
    sessionKey(libraryId, scope),
  ]);

/** Enough for every library on a server, and a bound in case it is not. */
export const LIBRARY_SESSION_LIMIT = 12;

/**
 * How deep a remembered grid is refreshed when it comes back on screen, in
 * items, and how much of one survives the app going to the background.
 *
 * The refresh used to re-fetch every page the viewer had scrolled past in
 * one request of `focusedIndex + 1` items. For a card a few thousand deep
 * into a big library that is exactly the multi-megabyte response, parsed on
 * the JS thread, that the paging exists to avoid. Past this depth only the
 * first page is refreshed and the remembered pages behind it are kept as
 * they were: a moment old, but on screen at once and at the same card.
 *
 * In the background the same bound caps what each remembered grid holds, so
 * a dozen deep grids cannot be the allocation that gets Astra killed on a
 * 1 GB stick. A viewer who was deeper than this comes back to the last kept
 * card rather than to a spinner.
 */
export const LIBRARY_RESTORE_LIMIT = 500;

/**
 * Remembered grids are a convenience. In the background each keeps its list
 * and place, cut to LIBRARY_RESTORE_LIMIT items, but loses its detail cache,
 * the bulk of it (see DETAIL_CACHE_LIMIT); on a memory warning they all go.
 */
onMemoryTrim((level) => {
  if (level === 'critical') {
    librarySessions.clear();
    return;
  }
  librarySessions.forEach((session, id) => {
    const truncated = session.items.length > LIBRARY_RESTORE_LIMIT;
    // A split view's per-library offsets cannot be reconstructed from the
    // retained merged items after dropping its tail. Forget that session;
    // the next visit starts from a coherent set of cursors.
    if (truncated && session.cursors !== null) {
      librarySessions.delete(id);
      return;
    }
    const items = session.items.slice(0, LIBRARY_RESTORE_LIMIT);
    librarySessions.set(id, {
      ...session,
      nextPageStartIndex: truncated
        ? session.itemsStartIndex + items.length
        : session.nextPageStartIndex,
      focusedIndex: Math.min(
        session.focusedIndex,
        Math.max(items.length - 1, 0),
      ),
      itemDetails: {},
      items,
    });
  });
});

/** Test seam: drops every remembered grid. */
export const resetLibrarySessions = () => {
  librarySessions.clear();
};

/**
 * Item ids to fill in around a focused card: the card itself first, then its
 * neighbours outward, forward before backward. Whichever way focus moves
 * next, the nearest cards are the ones already fetched, and the panel is
 * complete by the time it is looked at.
 */
export const detailPrefetchIds = (
  items: JellyfinMediaItem[],
  index: number,
) => {
  const ids: string[] = [];
  const add = (at: number) => {
    const item = items[at];
    if (item) {
      ids.push(item.id);
    }
  };

  add(index);
  for (let offset = 1; offset <= DETAIL_PREFETCH_RADIUS; offset += 1) {
    add(index + offset);
    add(index - offset);
  }

  return ids;
};

/**
 * Remembers where this library was left, so the next mount can pick it up.
 * Written on every change rather than on unmount: the navigation stack
 * unmounts the screen without warning, and a cleanup that read stale closure
 * state would remember the wrong card.
 */
export const useRememberSession = (
  sessionId: string,
  session: LibrarySession,
) => {
  const {
    filters,
    focusedIndex,
    itemDetails,
    items,
    itemsStartIndex,
    searchTerm,
    sortBy,
    sortDescending,
    totalCount,
    view,
  } = session;
  useEffect(() => {
    if (items.length === 0) {
      return;
    }

    librarySessions.set(sessionId, session);

    if (librarySessions.size > LIBRARY_SESSION_LIMIT) {
      const oldest = librarySessions.keys().next();
      if (!oldest.done) {
        librarySessions.delete(oldest.value);
      }
    }
    // The positions held in refs ride along with whichever field changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    filters,
    focusedIndex,
    itemDetails,
    items,
    itemsStartIndex,
    searchTerm,
    sessionId,
    sortBy,
    sortDescending,
    totalCount,
    view,
  ]);
};
