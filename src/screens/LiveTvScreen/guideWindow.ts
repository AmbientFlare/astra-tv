import type {LiveTvProgram} from '../../services/jellyfin/liveTv';

export const GUIDE_SLOT_MS = 30 * 60 * 1000;
export const GUIDE_WINDOW_MS = 3 * 60 * 60 * 1000;
export const GUIDE_CHANNEL_PAGE = 20;

export interface GuideCell {
  id: string;
  channelId: string;
  start: number;
  end: number;
  title: string;
  isGap: boolean;
  programId?: string;
}

export type GuideRange = {
  channelStart: number;
  channelEnd: number;
  timeStart: number;
  timeEnd: number;
};

const gapCell = (channelId: string, start: number, end: number): GuideCell => ({
  id: `${channelId}:gap:${start}:${end}`,
  channelId,
  start,
  end,
  title: 'No information',
  isGap: true,
});

export const buildGuideCells = (
  channelIds: string[],
  programs: Record<string, LiveTvProgram[]>,
  windowStart: number,
  windowEnd: number,
): Record<string, GuideCell[]> => {
  const result: Record<string, GuideCell[]> = {};
  for (const channelId of channelIds) {
    const source = [...(programs[channelId] ?? [])]
      .filter(
        (program) =>
          program.endTime > windowStart && program.startTime < windowEnd,
      )
      .sort(
        (a, b) =>
          a.startTime - b.startTime ||
          a.endTime - b.endTime ||
          a.id.localeCompare(b.id),
      );
    const cells: GuideCell[] = [];
    const boundaries = Array.from(
      new Set([
        windowStart,
        windowEnd,
        ...source.flatMap((program) => [
          Math.max(windowStart, program.startTime),
          Math.min(windowEnd, program.endTime),
        ]),
      ]),
    ).sort((a, b) => a - b);
    for (let i = 0; i < boundaries.length - 1; i += 1) {
      const start = boundaries[i];
      const end = boundaries[i + 1];
      if (end <= start) continue;
      const winner = source
        .filter(
          (program) => program.startTime <= start && program.endTime >= end,
        )
        .reduce<LiveTvProgram | undefined>(
          (best, program) =>
            !best || program.startTime >= best.startTime ? program : best,
          undefined,
        );
      const previous = cells[cells.length - 1];
      if (
        winner &&
        previous &&
        previous.programId === winner.id &&
        previous.end === start
      ) {
        previous.end = end;
      } else if (winner) {
        cells.push({
          id: `${channelId}:${winner.id}:${start}`,
          channelId,
          start,
          end,
          title: winner.name || 'No information',
          isGap: false,
          programId: winner.id,
        });
      } else if (previous?.isGap && previous.end === start) {
        previous.end = end;
        previous.id = `${channelId}:gap:${previous.start}:${end}`;
      } else {
        cells.push(gapCell(channelId, start, end));
      }
    }
    result[channelId] = cells;
  }
  return result;
};

// Cells for one channel over the blocks that have loaded. Adjacent blocks are
// built as one run, so a programme that crosses a block edge stays one cell.
export const cellsForLoadedBlocks = (
  channelId: string,
  programs: LiveTvProgram[],
  loadedBlockStarts: number[],
  blockMs: number,
  windowStart: number,
  windowEnd: number,
): GuideCell[] => {
  const runs: Array<[number, number]> = [];
  for (const blockStart of [...loadedBlockStarts].sort((a, b) => a - b)) {
    const start = Math.max(windowStart, blockStart);
    const end = Math.min(windowEnd, blockStart + blockMs);
    if (end <= start) continue;
    const last = runs[runs.length - 1];
    if (last && last[1] >= start) last[1] = Math.max(last[1], end);
    else runs.push([start, end]);
  }
  return runs.flatMap(
    ([start, end]) =>
      buildGuideCells([channelId], {[channelId]: programs}, start, end)[
        channelId
      ],
  );
};

export const nextRange = (
  current: GuideRange,
  need: GuideRange,
  totalChannels: number,
): GuideRange | null => {
  const channelStart = Math.min(current.channelStart, need.channelStart);
  const channelEnd = Math.max(current.channelEnd, need.channelEnd);
  const timeStart = Math.min(current.timeStart, need.timeStart);
  const timeEnd = Math.max(current.timeEnd, need.timeEnd);
  if (
    channelStart === current.channelStart &&
    channelEnd === current.channelEnd &&
    timeStart === current.timeStart &&
    timeEnd === current.timeEnd
  )
    return null;

  let nextChannelStart = current.channelStart;
  let nextChannelEnd = current.channelEnd;
  let nextTimeStart = current.timeStart;
  let nextTimeEnd = current.timeEnd;
  if (need.channelStart < current.channelStart) {
    nextChannelStart = Math.max(0, current.channelStart - GUIDE_CHANNEL_PAGE);
  }
  if (need.channelEnd > current.channelEnd) {
    nextChannelEnd = Math.min(
      totalChannels,
      current.channelEnd + GUIDE_CHANNEL_PAGE,
    );
  }
  if (need.timeStart < current.timeStart)
    nextTimeStart = current.timeStart - GUIDE_WINDOW_MS;
  if (need.timeEnd > current.timeEnd)
    nextTimeEnd = current.timeEnd + GUIDE_WINDOW_MS;
  return {
    channelStart: nextChannelStart,
    channelEnd: nextChannelEnd,
    timeStart: nextTimeStart,
    timeEnd: nextTimeEnd,
  };
};
