import {useRef} from 'react';

type Callbacks = Record<string, (...args: any[]) => any>;

/**
 * Wrappers that keep their identity for the component's life and call the
 * handlers from its latest draw, so a memoised child handed them does not
 * draw again just because its parent did.
 */
export const useLatestCallbacks = <T extends Callbacks>(handlers: T): T => {
  const latest = useRef(handlers);
  latest.current = handlers;
  const stable = useRef<T | null>(null);
  if (!stable.current) {
    stable.current = Object.fromEntries(
      Object.keys(handlers).map((name) => [
        name,
        (...args: any[]) => latest.current[name](...args),
      ]),
    ) as T;
  }
  return stable.current;
};
