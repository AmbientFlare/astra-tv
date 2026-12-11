/**
 * The player asks for the next shuffled title's stream once, in the last
 * seconds of the current title.
 */
import {act, renderHook} from '@testing-library/react-native';
import {createPositionStore} from '../src/screens/PlayerScreen/positionStore';
import {
  PREFETCH_LEAD_SECONDS,
  WARMUP_LEAD_SECONDS,
  useNextStreamPrefetch,
} from '../src/screens/PlayerScreen/useNextStreamPrefetch';

const next: any = {id: 'next-1', name: 'Sample Movie', type: 'Movie'};

const setup = (props: Partial<Parameters<typeof useNextStreamPrefetch>[0]>) => {
  const positionStore = createPositionStore(0);
  const prefetch = jest.fn();
  const hook = renderHook(
    (p: Parameters<typeof useNextStreamPrefetch>[0]) =>
      useNextStreamPrefetch(p),
    {
      initialProps: {
        enabled: true,
        next,
        durationSeconds: 200,
        positionStore,
        prefetch,
        ...props,
      },
    },
  );
  return {hook, positionStore, prefetch};
};

describe('useNextStreamPrefetch', () => {
  it('asks for the next title once, near the end', () => {
    const {positionStore, prefetch} = setup({});
    act(() => positionStore.set(100));
    expect(prefetch).not.toHaveBeenCalled();
    act(() => positionStore.set(200 - PREFETCH_LEAD_SECONDS + 1));
    act(() => positionStore.set(195));
    expect(prefetch).toHaveBeenCalledTimes(1);
    expect(prefetch).toHaveBeenCalledWith(next);
  });

  it('asks straight away for a title shorter than the lead', () => {
    const {prefetch} = setup({durationSeconds: 10});
    expect(prefetch).toHaveBeenCalledTimes(1);
  });

  it('does nothing outside a shuffle', () => {
    const {positionStore, prefetch} = setup({enabled: false});
    act(() => positionStore.set(199));
    expect(prefetch).not.toHaveBeenCalled();
  });

  it('waits until the next title is known', () => {
    const {hook, positionStore, prefetch} = setup({next: undefined});
    act(() => positionStore.set(199));
    expect(prefetch).not.toHaveBeenCalled();
    hook.rerender({
      enabled: true,
      next,
      durationSeconds: 200,
      positionStore,
      prefetch,
    });
    expect(prefetch).toHaveBeenCalledTimes(1);
  });

  it('starts the next transcode once, closer to the end than the prefetch', () => {
    const warm = jest.fn();
    const {positionStore, prefetch} = setup({warm});
    act(() => positionStore.set(200 - PREFETCH_LEAD_SECONDS + 1));
    expect(prefetch).toHaveBeenCalledTimes(1);
    expect(warm).not.toHaveBeenCalled();
    act(() => positionStore.set(200 - WARMUP_LEAD_SECONDS + 1));
    act(() => positionStore.set(199));
    expect(warm).toHaveBeenCalledTimes(1);
    expect(warm).toHaveBeenCalledWith(next);
  });

  it('does not start a transcode outside a shuffle', () => {
    const warm = jest.fn();
    const {positionStore} = setup({enabled: false, warm});
    act(() => positionStore.set(199));
    expect(warm).not.toHaveBeenCalled();
  });

  it('does nothing while the length is unknown', () => {
    const {positionStore, prefetch} = setup({durationSeconds: 0});
    act(() => positionStore.set(5));
    expect(prefetch).not.toHaveBeenCalled();
  });
});
