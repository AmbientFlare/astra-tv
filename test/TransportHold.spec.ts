import {
  HOLD_FIRE_MS,
  HOLD_RING_MS,
  TransportHold,
} from '../src/screens/PlayerScreen/overlay/transportHold';

const setup = (opts: {live?: boolean; hasNext?: boolean} = {}) => {
  const ctx = {live: opts.live ?? false, hasNext: opts.hasNext ?? true};
  const onRing = jest.fn();
  const onFire = jest.fn();
  const onNotice = jest.fn();
  const hold = new TransportHold({
    isLive: () => ctx.live,
    hasNext: () => ctx.hasNext,
    onRing,
    onFire,
    onNotice,
  });
  return {hold, ctx, onRing, onFire, onNotice};
};

describe('TransportHold', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('uses the decided timings', () => {
    expect(HOLD_FIRE_MS).toBe(3000);
    expect(HOLD_RING_MS).toBe(400);
  });

  it('shows the ring at 400 ms with a 2600 ms fill', () => {
    const {hold, onRing} = setup();
    hold.press(1);
    jest.advanceTimersByTime(399);
    expect(onRing).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(onRing).toHaveBeenCalledWith({kind: 'next', fillMs: 2600});
  });

  it('shows the start over ring for Rewind', () => {
    const {hold, onRing} = setup();
    hold.press(-1);
    jest.advanceTimersByTime(400);
    expect(onRing).toHaveBeenCalledWith({kind: 'startOver', fillMs: 2600});
  });

  it('a tap (release before the ring) fires nothing and shows nothing', () => {
    const {hold, onRing, onFire} = setup();
    hold.press(1);
    jest.advanceTimersByTime(100);
    hold.release(1);
    jest.advanceTimersByTime(5000);
    expect(onRing).not.toHaveBeenCalled();
    expect(onFire).not.toHaveBeenCalled();
  });

  it('a 3 s hold of Fast forward fires exactly once', () => {
    const {hold, onFire} = setup();
    hold.press(1);
    jest.advanceTimersByTime(2999);
    expect(onFire).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(onFire).toHaveBeenCalledTimes(1);
    expect(onFire).toHaveBeenCalledWith(1);
    hold.repeat(1);
    hold.press(1);
    jest.advanceTimersByTime(10000);
    expect(onFire).toHaveBeenCalledTimes(1);
  });

  it('a release at 2.5 s plays nothing and clears the ring', () => {
    const {hold, onRing, onFire} = setup();
    hold.press(1);
    jest.advanceTimersByTime(2500);
    hold.release(1);
    jest.advanceTimersByTime(5000);
    expect(onFire).not.toHaveBeenCalled();
    expect(onRing).toHaveBeenLastCalledWith(null);
  });

  it('a 3 s hold of Rewind fires start over', () => {
    const {hold, onFire} = setup();
    hold.press(-1);
    jest.advanceTimersByTime(3000);
    expect(onFire).toHaveBeenCalledWith(-1);
  });

  it('the ring clears when the hold fires, and release adds nothing', () => {
    const {hold, onRing} = setup();
    hold.press(-1);
    jest.advanceTimersByTime(2999);
    expect(onRing).toHaveBeenLastCalledWith({kind: 'startOver', fillMs: 2600});
    jest.advanceTimersByTime(1);
    expect(onRing).toHaveBeenLastCalledWith(null);
    const calls = onRing.mock.calls.length;
    expect(hold.isHolding(-1)).toBe(true);
    hold.release(-1);
    expect(onRing).toHaveBeenCalledTimes(calls);
    expect(hold.isHolding(-1)).toBe(false);
  });

  it('with no next title a 3 s hold fires nothing and shows the notice for 2 s', () => {
    const {hold, onFire, onNotice, onRing} = setup({hasNext: false});
    hold.press(1);
    jest.advanceTimersByTime(3000);
    expect(onFire).not.toHaveBeenCalled();
    expect(onNotice).toHaveBeenLastCalledWith(true);
    expect(onRing).toHaveBeenLastCalledWith(null);
    jest.advanceTimersByTime(1999);
    expect(onNotice).toHaveBeenLastCalledWith(true);
    jest.advanceTimersByTime(1);
    expect(onNotice).toHaveBeenLastCalledWith(false);
  });

  it('Rewind with no next title still starts over', () => {
    const {hold, onFire} = setup({hasNext: false});
    hold.press(-1);
    jest.advanceTimersByTime(3000);
    expect(onFire).toHaveBeenCalledWith(-1);
  });

  it('live never shows a ring or fires', () => {
    const {hold, onRing, onFire, onNotice} = setup({live: true});
    hold.press(1);
    expect(hold.isHolding(1)).toBe(false);
    jest.advanceTimersByTime(5000);
    expect(onRing).not.toHaveBeenCalled();
    expect(onFire).not.toHaveBeenCalled();
    expect(onNotice).not.toHaveBeenCalled();
  });

  it('reports a running hold only in its own direction', () => {
    const {hold} = setup();
    hold.press(1);
    expect(hold.isHolding(1)).toBe(true);
    expect(hold.isHolding(-1)).toBe(false);
    hold.release(-1);
    expect(hold.isHolding(1)).toBe(true);
    hold.release(1);
    expect(hold.isHolding(1)).toBe(false);
  });

  it('pressing the other direction restarts the hold', () => {
    const {hold, onFire} = setup();
    hold.press(1);
    jest.advanceTimersByTime(2000);
    hold.press(-1);
    jest.advanceTimersByTime(2999);
    expect(onFire).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(onFire).toHaveBeenCalledTimes(1);
    expect(onFire).toHaveBeenCalledWith(-1);
  });

  it('dispose stops everything', () => {
    const {hold, onRing, onFire} = setup();
    hold.press(1);
    hold.dispose();
    jest.advanceTimersByTime(5000);
    expect(onRing).not.toHaveBeenCalled();
    expect(onFire).not.toHaveBeenCalled();
  });
});
