import {useEffect, useRef} from 'react';
import type {JellyfinMediaItem} from '../../services/jellyfin';
import type {PositionStore} from './positionStore';

/** How long before the end of a shuffled title the next one is asked for. */
export const PREFETCH_LEAD_SECONDS = 30;
/**
 * How long before the end the next title's transcode is started. Inside the
 * server's one-minute idle limit, and long enough for a first segment.
 */
export const WARMUP_LEAD_SECONDS = 15;

/**
 * Calls `prefetch` once per next title, when the playhead enters the last
 * PREFETCH_LEAD_SECONDS of this one, and `warm` once, in the last
 * WARMUP_LEAD_SECONDS. Reads the playhead from the position
 * store, so it adds no re-render.
 */
export const useNextStreamPrefetch = ({
  enabled,
  next,
  durationSeconds,
  positionStore,
  prefetch,
  warm,
}: {
  enabled: boolean;
  next?: JellyfinMediaItem;
  durationSeconds: number;
  positionStore: PositionStore;
  prefetch: (next: JellyfinMediaItem) => void;
  warm?: (next: JellyfinMediaItem) => void;
}): void => {
  const asked = useRef<string | null>(null);
  const warmed = useRef<string | null>(null);
  const prefetchRef = useRef(prefetch);
  prefetchRef.current = prefetch;
  const warmRef = useRef(warm);
  warmRef.current = warm;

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
      if (
        warmed.current !== next.id &&
        seconds >= durationSeconds - WARMUP_LEAD_SECONDS
      ) {
        warmed.current = next.id;
        warmRef.current?.(next);
      }
    };
    check(positionStore.get());
    return positionStore.subscribe(check);
  }, [durationSeconds, enabled, next, positionStore]);
};
