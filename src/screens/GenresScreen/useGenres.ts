import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type {JellyfinLibrary} from '../../services/jellyfin';
import {scopeKnown} from '../../services/jellyfin/libraryScope';
import type {ServerProfile} from '../../services/storage';
import {videoScopeParentIds} from '../LibraryScreen/libraryScope';
import {
  genreSessionKey,
  genreSessions,
  loadGenreTiles,
  type GenreTileModel,
} from './genreData';

interface Options {
  serverProfile: ServerProfile;
  libraries: JellyfinLibrary[];
  hiddenLibraryIds: string[];
}

/**
 * The Genres page's tiles for the visible movie and show libraries. Asked
 * once a session; a page opened again draws the remembered tiles at once.
 */
export const useGenres = ({
  serverProfile,
  libraries,
  hiddenLibraryIds,
}: Options) => {
  // Strings, not the arrays: the navigator passes fresh ones on each render.
  const librariesKey = libraries
    .map(({id, type}) => `${id}:${type ?? ''}`)
    .join('|');
  const hiddenKey = hiddenLibraryIds.join(',');
  const parentIds = useMemo(
    () => videoScopeParentIds(libraries, hiddenLibraryIds),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [librariesKey, hiddenKey],
  );
  const key = genreSessionKey(serverProfile, parentIds);
  const session = genreSessions.get(key) ?? {};
  genreSessions.set(key, session);

  const [tiles, setTiles] = useState<GenreTileModel[] | null>(
    session.tiles ?? null,
  );
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const keyRef = useRef(key);
  keyRef.current = key;
  // Read once: preferred focus only counts as a tile first appears.
  const initialFocusName = useRef(session.focusedName).current;

  // With libraries hidden, the tiles wait for the library list.
  const known = scopeKnown(libraries, hiddenLibraryIds);

  useEffect(() => {
    if (!known) {
      return undefined;
    }
    const remembered = genreSessions.get(key)?.tiles;
    if (remembered) {
      setTiles(remembered);
      return;
    }
    let cancelled = false;
    setFailed(false);
    setTiles(null);
    loadGenreTiles(serverProfile, parentIds, (first) => {
      if (!cancelled) {
        setTiles(first);
      }
    })
      .then((done) => {
        const entry = genreSessions.get(key);
        if (entry) {
          entry.tiles = done;
        }
        if (!cancelled) {
          setTiles(done);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFailed(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [attempt, key, known, parentIds, serverProfile]);

  /** Remembers the focused tile for the way back. */
  const noteFocus = useCallback((name: string) => {
    const entry = genreSessions.get(keyRef.current);
    if (entry) {
      entry.focusedName = name;
    }
  }, []);

  return {
    tiles,
    isLoading: tiles === null && !failed,
    failed: tiles === null && failed,
    initialFocusName,
    noteFocus,
    retry: () => setAttempt((value) => value + 1),
  };
};
