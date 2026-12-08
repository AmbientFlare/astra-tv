import {useEffect, useState} from 'react';

/**
 * `value`, once it has stayed the same for `ms`. The first value is returned
 * at once. A change that follows another within the pause replaces it, so a
 * run of changes comes out as one.
 */
export const useDebouncedValue = <T>(value: T, ms: number): T => {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    if (Object.is(value, settled)) {
      return;
    }
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [ms, settled, value]);
  return settled;
};
