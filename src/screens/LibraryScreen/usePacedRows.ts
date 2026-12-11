import React, {useRef} from 'react';

/** The shortest time between two rows while UP or DOWN is held. */
export const ROW_PACE_MS = 200;
/** How long a move may wait for the TV to report focus before it is dropped. */
const ARRIVE_MS = 500;
/** Time for a row scrolled into view to be drawn before it takes focus. */
const DRAW_MS = 60;

interface Options {
  /** The card view at a place in the list, or null while it is not drawn. */
  nodeAt: (index: number) => any;
  /** Where the screen last heard focus was. */
  focusedIndexRef: React.MutableRefObject<number>;
  gridRef: React.MutableRefObject<any>;
  columns: number;
  count: number;
}

export interface PacedRows {
  /** Moves a row down (1) or up (-1), at the pace. */
  step: (direction: 1 | -1) => void;
  /** Where focus is, counting a move the TV has not reported yet. */
  here: () => number;
  /** The TV reports focus on a card. */
  noteFocus: (index: number) => void;
}

/**
 * UP and DOWN on the grid, one row at a time. Held, the remote repeats faster
 * than the stick can draw, so the TV's own moves ran ahead of the screen and
 * focus lost its place. Each card keeps the TV from moving up or down; this
 * moves focus instead, a row at most each pace. A press that comes between
 * paces waits for the next one rather than being lost, and only one waits.
 */
export const usePacedRows = (options: Options): PacedRows => {
  const latest = useRef(options);
  latest.current = options;
  const made = useRef<PacedRows | null>(null);
  if (!made.current) {
    let lastAt = -Infinity;
    let waiting: ReturnType<typeof setTimeout> | null = null;
    let waitingDirection: 1 | -1 = 1;
    let pending: {target: number; at: number; arrived: boolean} | null = null;

    const here = () => {
      if (pending && (pending.arrived || Date.now() - pending.at < ARRIVE_MS)) {
        return pending.target;
      }
      pending = null;
      return latest.current.focusedIndexRef.current;
    };

    const targetFrom = (from: number, direction: 1 | -1) => {
      const {columns, count} = latest.current;
      const target = from + direction * columns;
      if (direction < 0) return target >= 0 ? target : null;
      if (target < count) return target;
      // The short last row: the last poster, if it is on a lower row.
      const last = count - 1;
      return Math.floor(last / columns) > Math.floor(from / columns)
        ? last
        : null;
    };

    const move = (direction: 1 | -1) => {
      const target = targetFrom(here(), direction);
      if (target === null) return;
      lastAt = Date.now();
      pending = {target, at: lastAt, arrived: false};
      const {nodeAt, gridRef} = latest.current;
      const node = nodeAt(target);
      if (node) {
        node.requestTVFocus?.();
        return;
      }
      gridRef.current?.scrollToIndex?.({
        index: target,
        animated: false,
        viewPosition: 0.5,
      });
      setTimeout(() => {
        if (pending?.target === target) {
          latest.current.nodeAt(target)?.requestTVFocus?.();
        }
      }, DRAW_MS);
    };

    made.current = {
      step: (direction) => {
        const wait = lastAt + ROW_PACE_MS - Date.now();
        if (wait <= 0 && !waiting) {
          move(direction);
          return;
        }
        waitingDirection = direction;
        if (!waiting) {
          waiting = setTimeout(() => {
            waiting = null;
            move(waitingDirection);
          }, Math.max(0, wait));
        }
      },
      here,
      noteFocus: (index) => {
        if (!pending) return;
        if (index === pending.target) {
          pending.arrived = true;
        } else {
          pending = null;
        }
      },
    };
  }
  return made.current;
};
