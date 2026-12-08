import React, {useEffect, useState} from 'react';
import {
  getLibraryFilterValues,
  getLibraryGenres,
} from '../../services/jellyfin';
import type {JellyfinGenre} from '../../services/jellyfin/types';
import type {ServerProfile} from '../../services/storage';

interface Options {
  serverProfile: ServerProfile;
  libraryId?: string;
  /** What the grid shows; the lists are for the same item types. */
  includeItemTypes: string | null;
  /** The lists are fetched the first time this turns true. */
  wanted: boolean;
  mountedRef: React.MutableRefObject<boolean>;
}

const NONE = {
  genres: [] as JellyfinGenre[],
  ratings: [] as string[],
  decades: [] as number[],
};

/**
 * What the Filter panel offers: the genres, age ratings and decades the
 * library has items for. Asked once, when the panel is first wanted, and kept
 * for the life of the screen; a failed ask is tried again at the next open.
 */
export const useFilterValues = ({
  serverProfile,
  libraryId,
  includeItemTypes,
  wanted,
  mountedRef,
}: Options) => {
  const [values, setValues] = useState(NONE);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!wanted || loaded) {
      return;
    }
    const {serverUrl, accessToken, userId} = serverProfile;
    let cancelled = false;
    Promise.all([
      getLibraryGenres(
        serverUrl,
        accessToken,
        libraryId ?? '',
        userId,
        includeItemTypes,
      ),
      getLibraryFilterValues(
        serverUrl,
        accessToken,
        userId,
        libraryId,
        includeItemTypes,
      ),
    ])
      .then(([genres, {ratings, decades}]) => {
        if (!cancelled && mountedRef.current) {
          setValues({genres, ratings, decades});
          setLoaded(true);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [includeItemTypes, libraryId, loaded, mountedRef, serverProfile, wanted]);

  return values;
};
