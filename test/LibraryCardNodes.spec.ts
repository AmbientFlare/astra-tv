import {renderHook} from '@testing-library/react-native';
import {useCardNodes} from '../src/screens/LibraryScreen/useCardNodes';

describe('the grid card handles', () => {
  it('finds the card at the focused place when used, not when drawn', () => {
    const hook = renderHook(({index}: {index: number}) => useCardNodes(index), {
      initialProps: {index: 0},
    });
    const third = {name: 'third'};
    hook.result.current.refFor(3)(third);
    expect(hook.result.current.focusedCardRef.current).toBeNull();

    hook.rerender({index: 3});
    expect(hook.result.current.focusedCardRef.current).toBe(third);

    hook.result.current.refFor(3)(null);
    expect(hook.result.current.focusedCardRef.current).toBeNull();
  });

  it('finds the first card whatever has focus', () => {
    const hook = renderHook(({index}: {index: number}) => useCardNodes(index), {
      initialProps: {index: 5},
    });
    const first = {name: 'first'};
    hook.result.current.refFor(0)(first);
    expect(hook.result.current.firstCardRef.current).toBe(first);
  });

  it('hands each place the same ref and itself the same handles every draw', () => {
    const hook = renderHook(({index}: {index: number}) => useCardNodes(index), {
      initialProps: {index: 0},
    });
    const before = hook.result.current;
    const ref = before.refFor(2);
    hook.rerender({index: 1});
    expect(hook.result.current).toBe(before);
    expect(hook.result.current.refFor(2)).toBe(ref);
  });
});
