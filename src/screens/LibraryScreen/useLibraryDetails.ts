import React, {useCallback, useEffect, useRef, useState} from 'react';
import {getItemDetails, JellyfinMediaItem} from '../../services/jellyfin';
import {onMemoryTrim} from '../../services/memoryTrim';
import type {ServerProfile} from '../../services/storage';

/**
 * How far either side of the focused card to fetch details ahead of focus.
 * Two rows in each direction: enough that walking the grid at D-pad speed
 * lands on something already fetched, and small enough that scrolling the
 * length of a library does not queue hundreds of requests.
 */
export const DETAIL_PREFETCH_RADIUS = 6;

/**
 * Upper bound on cached per-item details. Each is roughly 10KB, so this is a
 * couple of megabytes at worst; entries are evicted in insertion order.
 */
const DETAIL_CACHE_LIMIT = 240;

interface Options {
  serverProfile: ServerProfile;
  /** Details a remembered grid already holds. */
  restoredDetails?: Record<string, JellyfinMediaItem>;
  /** Shared with the screen, which owns the mount. */
  mountedRef: React.MutableRefObject<boolean>;
  /** Id of the focused card; the one detail a memory trim keeps. */
  focusedItemIdRef: React.MutableRefObject<string | undefined>;
  /** Pending backdrop timer; the screen clears it when it unmounts. */
  backdropTimer: React.MutableRefObject<ReturnType<typeof setTimeout> | null>;
}

export interface LibraryDetails {
  /**
   * The heavy half of an item, keyed by item id, filled in as focus settles.
   * The grid request deliberately does not carry cast, media sources or
   * chapters (see browseItemFields), so the info panel renders what the grid
   * knows first and this fills the rest in a moment later.
   */
  itemDetails: Record<string, JellyfinMediaItem>;
  ensureDetails: (ids: string[]) => Promise<void>;
  backdropUrl: string | null;
  queueBackdrop: (url?: string) => void;
}

export const useLibraryDetails = ({
  serverProfile,
  restoredDetails,
  mountedRef,
  focusedItemIdRef,
  backdropTimer,
}: Options): LibraryDetails => {
  const [backdropUrl, setBackdropUrl] = useState<string | null>(null);
  const [itemDetails, setItemDetails] = useState<
    Record<string, JellyfinMediaItem>
  >(restoredDetails ?? {});
  /** Ids already fetched or in flight, so a re-focus does not refetch. */
  const detailRequestsRef = useRef(
    new Set<string>(Object.keys(restoredDetails ?? {})),
  );
  const queueBackdrop = useCallback(
    (url?: string) => {
      if (!url) {
        return;
      }

      if (backdropTimer.current) {
        clearTimeout(backdropTimer.current);
      }

      backdropTimer.current = setTimeout(() => {
        backdropTimer.current = null;
        if (!mountedRef.current) {
          return;
        }
        setBackdropUrl(url);
      }, 150);
    },
    [backdropTimer, mountedRef],
  );

  /**
   * Fetches the full item for `ids` that have not been asked for yet, in the
   * order given, so the focused card is filled before its neighbours. Runs
   * sequentially: a Fire TV walking a grid should not have a dozen requests
   * in flight, and each one is small enough that serialising them still
   * finishes well inside the time it takes to move focus another two rows.
   *
   * A failure is recorded as attempted rather than retried. The panel keeps
   * showing what the grid already gave it, which is the same thing it shows
   * while the request is still running.
   */
  const ensureDetails = useCallback(
    async (ids: string[]) => {
      for (const id of ids) {
        if (!mountedRef.current) {
          return;
        }
        if (detailRequestsRef.current.has(id)) {
          continue;
        }
        detailRequestsRef.current.add(id);

        try {
          const detail = await getItemDetails(
            serverProfile.serverUrl,
            serverProfile.accessToken,
            serverProfile.userId,
            id,
          );

          if (!mountedRef.current) {
            return;
          }

          setItemDetails((current) => {
            const next = {...current, [id]: detail};
            const keys = Object.keys(next);
            if (keys.length > DETAIL_CACHE_LIMIT) {
              for (const stale of keys.slice(
                0,
                keys.length - DETAIL_CACHE_LIMIT,
              )) {
                delete next[stale];
                detailRequestsRef.current.delete(stale);
              }
            }
            return next;
          });
        } catch (error) {
          // Nothing to show the user: the card and the panel's first pass
          // are already on screen and stay correct without this.
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [serverProfile],
  );

  // The open grid keeps its items, but only the focused card's details: the
  // rest refetch as focus reaches them.
  useEffect(
    () =>
      onMemoryTrim(() => {
        const keepId = focusedItemIdRef.current;
        setItemDetails((current) =>
          keepId && current[keepId] ? {[keepId]: current[keepId]} : {},
        );
        detailRequestsRef.current = new Set(keepId ? [keepId] : []);
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  return {itemDetails, ensureDetails, backdropUrl, queueBackdrop};
};
