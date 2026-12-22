/**
 * Waits for startup steps that do not depend on each other and were started
 * at once. Every step settles before this answers, so a step that fails early
 * never leaves another still writing into a session that is being torn down
 * (a stream request can open a live stream, which the release must close).
 *
 * The first failure in step order is the one thrown, as it would have been
 * had the steps run one after another; `onFailure` is told which step it was.
 */
export const settleTogether = async <T extends readonly unknown[]>(
  steps: {readonly [K in keyof T]: Promise<T[K]>},
  onFailure?: (index: number) => void,
): Promise<T> => {
  const results = await Promise.allSettled(
    steps as readonly Promise<unknown>[],
  );
  const failed = results.findIndex((result) => result.status === 'rejected');
  if (failed >= 0) {
    onFailure?.(failed);
    throw (results[failed] as PromiseRejectedResult).reason;
  }
  return results.map(
    (result) => (result as PromiseFulfilledResult<unknown>).value,
  ) as unknown as T;
};
