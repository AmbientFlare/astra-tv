import {useCallback, useEffect, useRef, useState} from 'react';

/** How long each hero title stays before the next. */
export const HERO_INTERVAL_MS = 10_000;

/**
 * Which hero title is showing. Moves on every 10 s while `active`, but only to
 * a title whose art is ready: otherwise it waits on the current one and moves
 * as soon as `markReady` reports the next. A key press (`touch`) restarts the
 * count; going inactive stops it, and coming back resumes on the same title.
 */
export const useHeroRotation = (
  count: number,
  {
    active,
    isReady,
    start = 0,
  }: {
    active: boolean;
    isReady: (index: number) => boolean;
    /** The title to open on, so a remounted hero resumes where it was. */
    start?: number;
  },
) => {
  const [index, setIndex] = useState(start);
  const [restarts, setRestarts] = useState(0);
  const current = count > 0 ? index % count : 0;
  const following = count > 1 ? (current + 1) % count : current;

  const isReadyRef = useRef(isReady);
  isReadyRef.current = isReady;
  const waitingRef = useRef(false);
  const activeRef = useRef(active);
  activeRef.current = active;

  useEffect(() => {
    waitingRef.current = false;
    if (!active || count < 2) {
      return;
    }
    const timer = setTimeout(() => {
      if (isReadyRef.current(following)) {
        setIndex(following);
      } else {
        waitingRef.current = true;
      }
    }, HERO_INTERVAL_MS);
    return () => clearTimeout(timer);
  }, [active, count, current, following, restarts]);

  const touch = useCallback(() => setRestarts((n) => n + 1), []);

  const next = useCallback(() => {
    if (count > 1 && isReadyRef.current(following)) {
      setIndex(following);
    }
    setRestarts((n) => n + 1);
  }, [count, following]);

  const markReady = useCallback(
    (ready: number) => {
      if (waitingRef.current && activeRef.current && ready === following) {
        waitingRef.current = false;
        setIndex(following);
      }
    },
    [following],
  );

  return {index: current, next, touch, markReady};
};
