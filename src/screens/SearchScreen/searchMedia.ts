import {searchItems} from '../../services/jellyfin';
import type {JellyfinLibrary} from '../../services/jellyfin';
import {
  acrossLibraries,
  scopeParentIds,
} from '../../services/jellyfin/libraryScope';

/** Server search caps one request at this many titles. */
const SEARCH_LIMIT = 60;

/**
 * Titles matching `term`, leaving out libraries hidden in Astra. With nothing
 * hidden this is the single search it always was.
 */
export const searchMedia = (
  session: {serverUrl: string; accessToken: string; userId: string},
  term: string,
  libraries: JellyfinLibrary[],
  hiddenIds: readonly string[],
) =>
  acrossLibraries(
    scopeParentIds(libraries, hiddenIds),
    (parentId) =>
      searchItems(
        session.serverUrl,
        session.accessToken,
        session.userId,
        term,
        parentId,
      ),
    {limit: SEARCH_LIMIT},
  );
