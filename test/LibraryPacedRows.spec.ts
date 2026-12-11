import {act, renderHook} from '@testing-library/react-native';
import {
  ROW_PACE_MS,
  usePacedRows,
} from '../src/screens/LibraryScreen/usePacedRows';

const COLUMNS = 6;

const setup = (count = 60, focused = 0, mounted = (_i: number) => true) => {
  const focus = jest.fn();
  const nodes = new Map<number, {requestTVFocus: () => void}>();
  const nodeAt = (index: number) => {
    if (!mounted(index)) return null;
    let node = nodes.get(index);
    if (!node) {
      node = {requestTVFocus: () => focus(index)};
      nodes.set(index, node);
    }
    return node;
  };
  const scrollToIndex = jest.fn();
  const props = {
    nodeAt,
    focusedIndexRef: {current: focused},
    gridRef: {current: {scrollToIndex}},
    columns: COLUMNS,
    count,
  };
  const hook = renderHook((p: typeof props) => usePacedRows(p), {
    initialProps: props,
  });
  return {hook, focus, scrollToIndex, props};
};

describe('a held UP or DOWN on the grid', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('moves one row at once on the first press', () => {
    const {hook, focus} = setup();
    act(() => {
      hook.result.current.step(1);
    });
    expect(focus).toHaveBeenCalledWith(6);
  });

  it('moves no faster than one row each pace, however fast the remote repeats', () => {
    const {hook, focus} = setup();
    act(() => {
      for (let t = 0; t < 10; t++) {
        hook.result.current.step(1);
        jest.advanceTimersByTime(50);
      }
    });
    // Half a second of key repeats every 50 ms: the first row at once, then
    // one each pace.
    expect(focus.mock.calls.map(([i]) => i)).toEqual([6, 12, 18]);
    act(() => {
      jest.advanceTimersByTime(ROW_PACE_MS);
    });
    // A press that came between paces still lands, once.
    expect(focus.mock.calls.map(([i]) => i)).toEqual([6, 12, 18, 24]);
    act(() => {
      jest.advanceTimersByTime(ROW_PACE_MS * 5);
    });
    expect(focus).toHaveBeenCalledTimes(4);
  });

  it('counts each row from the last one it moved to, before the TV reports focus', () => {
    const {hook, focus} = setup(60, 12);
    act(() => {
      hook.result.current.step(1);
      jest.advanceTimersByTime(ROW_PACE_MS);
      hook.result.current.step(1);
    });
    expect(focus.mock.calls.map(([i]) => i)).toEqual([18, 24]);
    expect(hook.result.current.here()).toBe(24);
  });

  it('goes back to where the TV says focus is once focus moves some other way', () => {
    const {hook, props} = setup(60, 0);
    act(() => {
      hook.result.current.step(1);
      hook.result.current.noteFocus(6);
      // RIGHT, which the TV moves on its own.
      hook.result.current.noteFocus(7);
    });
    props.focusedIndexRef.current = 7;
    expect(hook.result.current.here()).toBe(7);
  });

  it('moves UP a row', () => {
    const {hook, focus} = setup(60, 20);
    act(() => {
      hook.result.current.step(-1);
    });
    expect(focus).toHaveBeenCalledWith(14);
  });

  it('stays on the top row going UP, which the keys hand elsewhere', () => {
    const {hook, focus} = setup(60, 3);
    act(() => {
      hook.result.current.step(-1);
    });
    expect(focus).not.toHaveBeenCalled();
  });

  it('goes to the last poster from a column the short last row lacks', () => {
    // 58 posters: the last row holds 54 to 57.
    const {hook, focus} = setup(58, 52);
    act(() => {
      hook.result.current.step(1);
    });
    expect(focus).toHaveBeenCalledWith(57);
  });

  it('stays put going DOWN on the last row', () => {
    const {hook, focus} = setup(58, 55);
    act(() => {
      hook.result.current.step(1);
    });
    expect(focus).not.toHaveBeenCalled();
  });

  let mountedNow = false;
  it('scrolls a row that is not drawn yet into view, then moves to it', () => {
    const {hook, focus, scrollToIndex} = setup(
      60,
      0,
      (i) => mountedNow || i !== 6,
    );
    act(() => {
      hook.result.current.step(1);
    });
    expect(scrollToIndex).toHaveBeenCalledWith(
      expect.objectContaining({index: 6, animated: false}),
    );
    expect(focus).toHaveBeenCalledTimes(0);
    mountedNow = true;
    act(() => {
      jest.advanceTimersByTime(100);
    });
    expect(focus).toHaveBeenCalledWith(6);
  });
});
