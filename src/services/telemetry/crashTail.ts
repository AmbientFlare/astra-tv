import {getTraces} from '../logging/trace';
import {getItem, setItem, removeItem} from '../storageAdapter';
import {scrubText} from './envelope';
import {JS_ERROR_DETAIL_MAX} from './jsErrors';
import {crashContext} from './playbackStats';

const KEY = 'astra.telemetry.crashtail.v1';
const PENDING_KEY = 'astra.telemetry.crashtail.pending.v1';
const CLEAN_KEY = 'astra.telemetry.cleanexit.v1';
const INTERVAL = 30000;
const MAX_AGE = 14 * 24 * 60 * 60 * 1000;

export interface CrashTail {
  traces: Array<{label: string; detail: string; atMs: number}>;
  savedAtMs: number;
  sid?: string;
  cleanExit?: boolean;
  /** The device's boot clock at the save, in milliseconds. */
  bootMs?: number;
  /** The playback and app state at the last save (playbackStats.ts). */
  ctx?: Record<string, unknown>;
}

let timer: ReturnType<typeof setInterval> | undefined;
let preparePromise:
  | Promise<(CrashTail & {cleanExit: boolean}) | undefined>
  | undefined;
let original: (CrashTail & {cleanExit: boolean}) | undefined;

/** Milliseconds since the device started, where the runtime offers it. */
const readBootMs = (): number | undefined => {
  const now = (global as {nativePerformanceNow?: () => number})
    .nativePerformanceNow;
  const value = typeof now === 'function' ? now() : undefined;
  return Number.isFinite(value) ? Math.round(value as number) : undefined;
};

/**
 * Adds `ctx.rebooted`: whether the device restarted after the save. A stick
 * that lost power ends as uncleanly as a crash does, and its boot clock is
 * the only thing that tells the two apart.
 */
const withReboot = (tail: CrashTail): CrashTail => {
  const bootMs = readBootMs();
  return bootMs === undefined || !Number.isFinite(tail.bootMs)
    ? tail
    : {...tail, ctx: {...tail.ctx, rebooted: bootMs < tail.bootMs!}};
};

const pendingWrites = new Map<string, () => Promise<void>>();
let writer: Promise<void> | undefined;
// At most one native write and one latest request per storage key. A stalled
// native store cannot accumulate an unbounded chain of timer callbacks.
const write = (key: string, action: () => Promise<void>): Promise<void> => {
  pendingWrites.set(key, action);
  if (!writer) {
    writer = Promise.resolve()
      .then(async () => {
        while (pendingWrites.size) {
          const [nextKey, nextAction] = pendingWrites.entries().next().value!;
          pendingWrites.delete(nextKey);
          try {
            await nextAction();
          } catch {
            /* best effort */
          }
        }
      })
      .finally(() => {
        writer = undefined;
      });
  }
  return writer;
};

const valid = (value: unknown): value is CrashTail => {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const item = value as CrashTail;
  return (
    Number.isFinite(item.savedAtMs) &&
    item.savedAtMs <= Date.now() &&
    Date.now() - item.savedAtMs <= MAX_AGE &&
    (item.ctx === undefined ||
      (typeof item.ctx === 'object' && item.ctx !== null)) &&
    (item.sid === undefined ||
      (typeof item.sid === 'string' && item.sid.length <= 128)) &&
    Array.isArray(item.traces) &&
    item.traces.length <= 40 &&
    item.traces.every(
      (t) =>
        t &&
        typeof t.label === 'string' &&
        t.label.length <= 128 &&
        typeof t.detail === 'string' &&
        t.detail.length <= 2000 &&
        Number.isFinite(t.atMs),
    )
  );
};

const safeRead = async (key: string): Promise<CrashTail | undefined> => {
  try {
    const raw = await getItem(key);
    if (!raw || raw.length > 65536) {
      return undefined;
    }
    const parsed = JSON.parse(raw);
    return valid(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
};

export const prepareCrashTail = async (): Promise<
  (CrashTail & {cleanExit: boolean}) | undefined
> => {
  if (preparePromise) {
    return preparePromise;
  }
  preparePromise = (async () => {
    try {
      const pending = await safeRead(PENDING_KEY);
      const stored = pending ? undefined : await safeRead(KEY);
      const prior = pending ?? (stored && withReboot(stored));
      const cleanExit =
        pending?.cleanExit ?? (await getItem(CLEAN_KEY)) === '1';
      if (!pending && prior) {
        await setItem(PENDING_KEY, JSON.stringify({...prior, cleanExit}));
        // Consumed: a run that crashes before tracing anything must not
        // report this tail a second time as its own.
        await removeItem(KEY);
      }
      original = prior ? {...prior, cleanExit} : undefined;
      await markActive();
      return original;
    } catch {
      return original;
    }
  })();
  return preparePromise;
};

export const persistCrashTail = async (sid?: string): Promise<void> => {
  await write(KEY, async () => {
    try {
      const traces = getTraces()
        .slice(-40)
        .map(({label, detail, atMs}) => ({
          label: scrubText(label).slice(0, 128),
          detail: scrubText(detail).slice(
            0,
            label.startsWith('js.') ? JS_ERROR_DETAIL_MAX : 300,
          ),
          atMs,
        }));
      if (!traces.length) {
        return;
      }
      await setItem(
        KEY,
        JSON.stringify({
          traces,
          savedAtMs: Date.now(),
          bootMs: readBootMs(),
          sid,
          ctx: crashContext(),
        }),
      );
    } catch {
      /* telemetry must never affect playback */
    }
  });
};

export const acknowledgeCrashTail = async (
  savedAtMs: number,
): Promise<void> => {
  await write(PENDING_KEY, async () => {
    const pending = await safeRead(PENDING_KEY);
    if (pending?.savedAtMs === savedAtMs) {
      await removeItem(PENDING_KEY);
    }
  });
};
export const markActive = (): Promise<void> =>
  write(CLEAN_KEY, () => setItem(CLEAN_KEY, '0'));
export const markCleanExit = (): Promise<void> =>
  write(CLEAN_KEY, () => setItem(CLEAN_KEY, '1'));
export const startCrashTailPersistence = (
  sessionProvider?: () => {sid?: string},
): void => {
  if (timer !== undefined) {
    return;
  }
  timer = setInterval(() => {
    persistCrashTail(sessionProvider?.()?.sid);
  }, INTERVAL);
};
export const stopCrashTailPersistence = (): void => {
  if (timer !== undefined) {
    clearInterval(timer);
  }
  timer = undefined;
};
