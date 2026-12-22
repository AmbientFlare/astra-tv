import {settleTogether} from '../src/screens/PlayerScreen/settleTogether';

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return {promise, resolve, reject};
};
const flush = async () => {
  for (let n = 0; n < 10; n++) {
    await Promise.resolve();
  }
};

describe('settleTogether', () => {
  it('answers with every result in order', async () => {
    await expect(
      settleTogether([Promise.resolve('player'), Promise.resolve(2)] as const),
    ).resolves.toEqual(['player', 2]);
  });

  it('waits for the slower step before reporting an early failure', async () => {
    const slow = deferred<string>();
    let settled = false;
    const together = settleTogether([
      Promise.reject(new Error('player failed')),
      slow.promise,
    ] as const).catch((error) => {
      settled = true;
      throw error;
    });
    await flush();
    expect(settled).toBe(false);
    slow.resolve('stream');
    await expect(together).rejects.toThrow('player failed');
  });

  it('throws the first failure in step order and names its step', async () => {
    const first = deferred<string>();
    const second = deferred<string>();
    const failed: number[] = [];
    const together = settleTogether(
      [first.promise, second.promise] as const,
      (index) => failed.push(index),
    );
    second.reject(new Error('stream failed'));
    await flush();
    first.reject(new Error('player failed'));
    await expect(together).rejects.toThrow('player failed');
    expect(failed).toEqual([0]);
  });

  it('names a later step when only that one failed', async () => {
    const failed: number[] = [];
    await expect(
      settleTogether(
        [Promise.resolve('player'), Promise.reject(new Error('no stream'))],
        (index) => failed.push(index),
      ),
    ).rejects.toThrow('no stream');
    expect(failed).toEqual([1]);
  });
});
