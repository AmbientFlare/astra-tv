import {useEffect, useRef} from 'react';
import type {JellyfinMediaItem} from '../../services/jellyfin';
import type {PositionStore} from './positionStore';

/** How long before the end of a shuffled title the next one is asked for. */
export const PREFETCH_LEAD_SECONDS = 30;

/**
 * Calls `prefetch` once per next title, when the playhead enters the last
 * PREFETCH_LEAD_SECONDS of this one. Reads the playhead from the position
 * store, so it adds no re-render.
 */
export const useNextStreamPrefetch = ({
  enabled,
  next,
  durationSeconds,
  positionStore,
  prefetch,
}: {
  enabled: boolean;
  next?: JellyfinMediaItem;
  durationSeconds: number;
  positionStore: PositionStore;
  prefetch: (next: JellyfinMediaItem) => void;
}): void => {
  const asked = useRef<string | null>(null);
  const prefetchRef = useRef(prefetch);
  prefetchRef.current = prefetch;

  useEffect(() => {
    if (!enabled || !next || !(durationSeconds > 0)) {
      return;
    }
    const check = (seconds: number) => {
      if (
        asked.current !== next.id &&
        seconds >= durationSeconds - PREFETCH_LEAD_SECONDS
      ) {
        asked.current = next.id;
        prefetchRef.current(next);
      }
    };
    check(positionStore.get());
    return positionStore.subscribe(check);
  }, [durationSeconds, enabled, next, positionStore]);
};
