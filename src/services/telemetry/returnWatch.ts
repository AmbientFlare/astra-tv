import {trace} from '../logging/trace';

/**
 * What happens in the first moments after the viewer comes back to Astra.
 *
 * A return that ends in a frozen screen and one that ends in a crash leave
 * the same last breadcrumb. These say whether frames kept coming and whether
 * the remote still reached the app. Timings and counts only: which keys were
 * pressed is never recorded.
 */
const KEYS_NOTED = 3;

let left = false;
let returnedAt: number | undefined;
let keys = 0;

/** Follows the app to the background and back. */
export const watchReturn = (active: boolean): void => {
  if (!active) {
    left = true;
    returnedAt = undefined;
    return;
  }
  if (!left) return;
  left = false;
  const at = Date.now();
  returnedAt = at;
  keys = 0;
  // The first callback can belong to a frame queued before the app left.
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (returnedAt === at) trace('return.frame', `ms=${Date.now() - at}`);
    }),
  );
};

/** Notes the first few remote presses after a return. */
export const noteReturnKey = (): void => {
  if (returnedAt === undefined || keys >= KEYS_NOTED) return;
  keys += 1;
  trace('return.key', `n=${keys} ms=${Date.now() - returnedAt}`);
};
