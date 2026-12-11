export const HOLD_FIRE_MS = 3000;
export const HOLD_RING_MS = 400;
export const HOLD_RING_FILL_MS = HOLD_FIRE_MS - HOLD_RING_MS; // 2600
export const NOTICE_MS = 2000;

export type HoldDirection = 1 | -1;

/** What the ring shows: Fast forward plays next, Rewind starts over. */
export interface HoldRing {
  kind: 'next' | 'startOver';
  fillMs: number;
}

export interface TransportHoldOptions {
  /** Live TV never shows a ring or fires. */
  isLive: () => boolean;
  hasNext: () => boolean;
  /** The ring appears (a hold) or clears (null). */
  onRing: (hold: HoldRing | null) => void;
  /** The 3 s hold completed. 1 = play next, -1 = start over. Fires once. */
  onFire: (direction: HoldDirection) => void;
  /**
   * Fast forward fired with no next title: true shows "No next episode", and
   * false hides it again NOTICE_MS later.
   */
  onNotice: (visible: boolean) => void;
  /** Injected for tests; default to the global timers (Jest fake timers work). */
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

interface ActiveHold {
  direction: HoldDirection;
  ringShown: boolean;
  fired: boolean;
  ringTimer: unknown;
  fireTimer: unknown;
}

/**
 * Times a held Rewind or Fast forward key. Feed it the key's press, repeat and
 * release events; the tap itself is sent by the key dispatcher, not here.
 */
export class TransportHold {
  private active: ActiveHold | null = null;
  private noticeTimer: unknown = null;
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (handle: unknown) => void;

  constructor(private readonly options: TransportHoldOptions) {
    this.setTimer = options.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer =
      options.clearTimer ??
      ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>));
  }

  /** True while a hold in this direction is running (key still down). */
  isHolding(direction: HoldDirection): boolean {
    return this.active?.direction === direction;
  }

  press(direction: HoldDirection): void {
    if (this.options.isLive()) {
      return;
    }
    if (this.active?.direction === direction) {
      // The same key again while held is a repeat.
      return;
    }
    this.cancel();
    const hold: ActiveHold = {
      direction,
      ringShown: false,
      fired: false,
      ringTimer: null,
      fireTimer: null,
    };
    hold.ringTimer = this.setTimer(() => {
      if (this.active !== hold || this.options.isLive()) {
        return;
      }
      hold.ringShown = true;
      this.options.onRing({
        kind: direction === 1 ? 'next' : 'startOver',
        fillMs: HOLD_RING_FILL_MS,
      });
    }, HOLD_RING_MS);
    hold.fireTimer = this.setTimer(() => {
      if (this.active !== hold || this.options.isLive()) {
        return;
      }
      hold.fired = true;
      // The ring has done its job once the hold fires, either way.
      if (hold.ringShown) {
        hold.ringShown = false;
        this.options.onRing(null);
      }
      if (direction === 1 && !this.options.hasNext()) {
        this.showNotice();
        return;
      }
      this.options.onFire(direction);
    }, HOLD_FIRE_MS);
    this.active = hold;
  }

  /** Repeats are ignored: the press already started the clock. */
  repeat(_direction: HoldDirection): void {}

  release(direction: HoldDirection): void {
    if (this.active?.direction === direction) {
      this.cancel();
    }
  }

  dispose(): void {
    this.cancel(false);
    if (this.noticeTimer !== null) {
      this.clearTimer(this.noticeTimer);
      this.noticeTimer = null;
    }
  }

  private cancel(emit = true): void {
    const hold = this.active;
    if (!hold) {
      return;
    }
    this.active = null;
    this.clearTimer(hold.ringTimer);
    this.clearTimer(hold.fireTimer);
    if (emit && hold.ringShown) {
      this.options.onRing(null);
    }
  }

  private showNotice(): void {
    if (this.noticeTimer !== null) {
      this.clearTimer(this.noticeTimer);
    }
    this.options.onNotice(true);
    this.noticeTimer = this.setTimer(() => {
      this.noticeTimer = null;
      this.options.onNotice(false);
    }, NOTICE_MS);
  }
}
