import React, {useCallback, useState} from 'react';
import {getItemsPage} from '../../services/jellyfin';
import type {ServerProfile} from '../../services/storage';
import {
  fetchAlphaOffsets,
  letterForIndex,
  type AlphaKey,
  type AlphaOffsets,
} from './alphaIndex';
import type {LibraryScope} from './libraryQuery';
import {libraryBrowseScope, type LibraryItems} from './useLibraryItems';

interface Options {
  serverProfile: ServerProfile;
  libraryId?: string;
  libraryType?: string;
  scope?: LibraryScope;
  imageType: 'Primary' | 'Thumb' | 'Banner';
  filterQuery: LibraryItems['filterQuery'];
  totalCount: number;
  itemsStartIndex: number;
  focusedIndex: number;
  jumpToOffset: LibraryItems['jumpToOffset'];
  /** Shared with the screen, which owns the mount. */
  mountedRef: React.MutableRefObject<boolean>;
  /** The items hook drops these when a new list loads. */
  alphaOffsets: AlphaOffsets | null;
  setAlphaOffsets: (offsets: AlphaOffsets | null) => void;
  alphaRequestRef: React.MutableRefObject<Promise<AlphaOffsets | null> | null>;
  alphaGenerationRef: React.MutableRefObject<number>;
  setActiveLetter: (letter: AlphaKey) => void;
}

export interface AlphaIndex {
  alphaLoading: boolean;
  loadAlphaIndex: () => Promise<AlphaOffsets | null>;
  jumpToLetter: (letter: AlphaKey, focusCard?: boolean) => void;
}

export const useAlphaIndex = ({
  serverProfile,
  libraryId,
  libraryType,
  scope,
  imageType,
  filterQuery,
  totalCount,
  itemsStartIndex,
  focusedIndex,
  jumpToOffset,
  mountedRef,
  alphaOffsets,
  setAlphaOffsets,
  alphaRequestRef,
  alphaGenerationRef,
  setActiveLetter,
}: Options): AlphaIndex => {
  const [alphaLoading, setAlphaLoading] = useState(false);

  const loadAlphaIndex = useCallback((): Promise<AlphaOffsets | null> => {
    // A-Z positions come from one library's name order; a merged view has
    // none to jump through.
    if (scope) return Promise.resolve(null);
    if (alphaOffsets) return Promise.resolve(alphaOffsets);
    if (alphaRequestRef.current) return alphaRequestRef.current;
    if (totalCount <= 0) return Promise.resolve(null);
    setAlphaLoading(true);
    const alphaGeneration = alphaGenerationRef.current;
    const request = fetchAlphaOffsets(
      async (nameLessThan) =>
        (
          await getItemsPage(
            serverProfile.serverUrl,
            serverProfile.accessToken,
            libraryId ?? '',
            serverProfile.userId,
            {
              ...filterQuery,
              imageType: imageType,
              ...libraryBrowseScope(libraryType),
              sortBy: 'name',
              sortDescending: false,
              startIndex: 0,
              limit: 1,
              nameLessThan,
            },
          )
        ).totalRecordCount,
      totalCount,
    )
      .then((offsets) => {
        if (
          mountedRef.current &&
          alphaGeneration === alphaGenerationRef.current
        ) {
          setAlphaOffsets(offsets);
          setActiveLetter(
            letterForIndex(offsets, itemsStartIndex + focusedIndex),
          );
          return offsets;
        }
        return null;
      })
      .catch(() => {
        if (
          mountedRef.current &&
          alphaGeneration === alphaGenerationRef.current
        ) {
          setAlphaOffsets(null);
        }
        return null;
      })
      .finally(() => {
        if (alphaRequestRef.current === request) {
          alphaRequestRef.current = null;
        }
        if (
          mountedRef.current &&
          alphaGeneration === alphaGenerationRef.current
        ) {
          setAlphaLoading(false);
        }
      });
    alphaRequestRef.current = request;
    return request;
  }, [
    alphaGenerationRef,
    alphaOffsets,
    alphaRequestRef,
    mountedRef,
    setActiveLetter,
    setAlphaOffsets,
    scope,
    imageType,
    filterQuery,
    libraryId,
    libraryType,
    serverProfile,
    totalCount,
    itemsStartIndex,
    focusedIndex,
  ]);

  const jumpToLetter = useCallback(
    (letter: AlphaKey, focusCard = true) => {
      loadAlphaIndex().then((offsets) => {
        if (offsets) jumpToOffset(offsets[letter], letter, focusCard);
      });
    },
    [jumpToOffset, loadAlphaIndex],
  );

  return {alphaLoading, loadAlphaIndex, jumpToLetter};
};
