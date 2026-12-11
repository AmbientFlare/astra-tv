import type {JellyfinStreamInfo} from '../jellyfin';

/**
 * The next title's stream, asked for in the last seconds of a shuffled title
 * so the next player can start without waiting on PlaybackInfo.
 *
 * Only a player asking for exactly the same stream takes it: same server,
 * viewer, title, start and version, both leaving the bitrate cap to the
 * saved setting. After a choice the viewer made, or an answer that failed or
 * got old, the player asks the server itself, as it always did. PlaybackInfo opens nothing on the server,
 * so an answer nobody takes costs nothing to leave behind.
 */
export interface PrefetchKey {
  serverUrl: string;
  userId?: string;
  itemId: string;
  startTicks: number;
  mediaSourceId?: string;
}

export const PREFETCH_MAX_AGE_MS = 3 * 60_000;

let pending: {
  key: PrefetchKey;
  atMs: number;
  stream: Promise<JellyfinStreamInfo>;
} | null = null;

const sameKey = (a: PrefetchKey, b: PrefetchKey): boolean =>
  a.serverUrl === b.serverUrl &&
  a.userId === b.userId &&
  a.itemId === b.itemId &&
  a.startTicks === b.startTicks &&
  a.mediaSourceId === b.mediaSourceId;

export const prefetchStream = (
  key: PrefetchKey,
  request: () => Promise<JellyfinStreamInfo>,
  nowMs: number = Date.now(),
): void => {
  if (
    pending &&
    sameKey(pending.key, key) &&
    nowMs - pending.atMs <= PREFETCH_MAX_AGE_MS
  ) {
    return;
  }
  const entry = {key, atMs: nowMs, stream: request()};
  pending = entry;
  entry.stream.catch(() => {
    if (pending === entry) {
      pending = null;
    }
  });
};

/** The stream fetched for `key`, once; undefined when there is none to use. */
export const takePrefetchedStream = (
  key: PrefetchKey,
  nowMs: number = Date.now(),
): Promise<JellyfinStreamInfo> | undefined => {
  if (!pending || !sameKey(pending.key, key)) {
    return undefined;
  }
  const entry = pending;
  pending = null;
  return nowMs - entry.atMs <= PREFETCH_MAX_AGE_MS ? entry.stream : undefined;
};

/** The stream fetched for `key`, left in place for the player to take. */
export const peekPrefetchedStream = (
  key: PrefetchKey,
  nowMs: number = Date.now(),
): Promise<JellyfinStreamInfo> | undefined =>
  pending &&
  sameKey(pending.key, key) &&
  nowMs - pending.atMs <= PREFETCH_MAX_AGE_MS
    ? pending.stream
    : undefined;

export const clearPrefetchedStream = (): void => {
  pending = null;
};
