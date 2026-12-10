/**
 * Work that can wait until the viewer has a screen: it runs once the launch
 * splash has let go (Home fully drawn, or the first other screen), so it does
 * not compete with Home's reads, requests and rendering on a slow stick.
 */

/** How long after the launch screen has drawn deferred work waits. */
export const AFTER_LAUNCH_DELAY_MS = 1500;
/** Deferred work runs by this point even if no screen ever reports drawn. */
export const AFTER_LAUNCH_CAP_MS = 15000;

let settled = false;
let queue: Array<() => void> = [];
let capTimer: ReturnType<typeof setTimeout> | undefined;
let flushTimer: ReturnType<typeof setTimeout> | undefined;

const flush = () => {
  flushTimer = undefined;
  const tasks = queue;
  queue = [];
  tasks.forEach((run) => run());
};

/**
 * Runs `task` after the launch; straight away (on the next tick) if that has
 * already happened. Returns a function that drops it if it has not run yet.
 */
export const afterLaunch = (task: () => void): (() => void) => {
  let done = false;
  const run = () => {
    if (done) {
      return;
    }
    done = true;
    try {
      task();
    } catch {
      // One failed piece of deferred work must not stop the rest.
    }
  };
  if (settled) {
    setTimeout(run, 0);
  } else {
    queue.push(run);
    capTimer ??= setTimeout(markLaunchSettled, AFTER_LAUNCH_CAP_MS);
  }
  return () => {
    done = true;
  };
};

/** The launch screen has drawn. Only the first call does anything. */
export const markLaunchSettled = (): void => {
  if (settled) {
    return;
  }
  settled = true;
  if (capTimer !== undefined) {
    clearTimeout(capTimer);
    capTimer = undefined;
  }
  flushTimer = setTimeout(flush, AFTER_LAUNCH_DELAY_MS);
};

/** For tests: back to a fresh launch, with nothing waiting. */
export const resetLaunchSettled = (): void => {
  settled = false;
  queue = [];
  if (capTimer !== undefined) {
    clearTimeout(capTimer);
  }
  if (flushTimer !== undefined) {
    clearTimeout(flushTimer);
  }
  capTimer = undefined;
  flushTimer = undefined;
};
