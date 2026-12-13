import type {ChapterInfo} from './contract';

const FORWARD_MARGIN_SEC = 0.5;
const RESTART_AFTER_SEC = 3;

/**
 * Where a Rewind or Fast forward tap jumps to, or null when the caller should
 * fall back to its one-step seek (no chapters, or no chapter ahead).
 */
export const chapterTarget = (
  chapters: readonly ChapterInfo[],
  fromSec: number,
  dir: 1 | -1,
): number | null => {
  if (chapters.length === 0) {
    return null;
  }
  const starts = chapters.map((c) => c.startSec).sort((a, b) => a - b);
  if (dir === 1) {
    const next = starts.find((start) => start > fromSec + FORWARD_MARGIN_SEC);
    return next === undefined ? null : next;
  }
  let current = -1;
  starts.forEach((start, i) => {
    if (start <= fromSec) {
      current = i;
    }
  });
  if (current === -1) {
    return 0;
  }
  if (fromSec - starts[current] > RESTART_AFTER_SEC) {
    return starts[current];
  }
  return current === 0 ? 0 : starts[current - 1];
};

/**
 * The chapter the chapters row opens on: the last one that has started by
 * `fromSec` (the first one before any has).
 */
export const currentChapterIndex = (
  chapters: readonly ChapterInfo[],
  fromSec: number,
): number => {
  let current = 0;
  chapters.forEach((chapter, i) => {
    if (chapter.startSec <= fromSec) {
      current = i;
    }
  });
  return current;
};
