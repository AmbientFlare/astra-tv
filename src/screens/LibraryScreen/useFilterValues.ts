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
  /**
   * A cross-library view's libraries, asked one by one so a hidden library
   * offers nothing; null when one request covers them all.
   */
  parentIds?: string[] | null;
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

type FilterValues = typeof NONE;

/** Each library's lists as one: every genre, rating and decade once. */
export const mergeFilterValues = (lists: FilterValues[]): FilterValues => {
  const genres = new Map<string, JellyfinGenre>();
  lists.forEach((list) =>
    list.genres.forEach((genre) => genres.set(genre.id, genre)),
  );
  return {
    genres: Array.from(genres.values()).sort((a, b) =>
      a.name.localeCompare(b.name, undefined, {sensitivity: 'base'}),
    ),
    ratings: Array.from(new Set(lists.flatMap(({ratings}) => ratings))),
    decades: Array.from(new Set(lists.flatMap(({decades}) => decades))).sort(
      (a, b) => b - a,
    ),
  };
};

/**
 * What the Filter panel offers: the genres, age ratings and decades the
 * library has items for. Asked once, when the panel is first wanted, and kept
 * for the life of the screen; a failed ask is tried again at the next open.
 */
export const useFilterValues = ({
  serverProfile,
  libraryId,
  parentIds: parentList = null,
  includeItemTypes,
  wanted,
  mountedRef,
}: Options) => {
  // A string, not the array, so an equal list does not ask again.
  const parentIds = parentList === null ? null : parentList.join(',');
  const [values, setValues] = useState(NONE);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!wanted || loaded) {
      return;
    }
    const {serverUrl, accessToken, userId} = serverProfile;
    let cancelled = false;
    const valuesOf = (parentId?: string) =>
      Promise.all([
        getLibraryGenres(
          serverUrl,
          accessToken,
          parentId ?? '',
          userId,
          includeItemTypes,
        ),
        getLibraryFilterValues(
          serverUrl,
          accessToken,
          userId,
          parentId,
          includeItemTypes,
        ),
      ]).then(([genres, {ratings, decades}]) => ({genres, ratings, decades}));
    const parents =
      parentIds === null ? null : parentIds.split(',').filter(Boolean);
    (parents
      ? Promise.all(parents.map(valuesOf)).then(mergeFilterValues)
      : valuesOf(libraryId)
    )
      .then((next) => {
        if (!cancelled && mountedRef.current) {
          setValues(next);
          setLoaded(true);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [
    includeItemTypes,
    libraryId,
    loaded,
    mountedRef,
    parentIds,
    serverProfile,
    wanted,
  ]);

  return values;
};
