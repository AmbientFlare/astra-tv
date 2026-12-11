import {
  buildGuideCells,
  cellsForLoadedBlocks,
  GUIDE_CHANNEL_PAGE,
  GUIDE_WINDOW_MS,
  nextRange,
} from '../src/screens/LiveTvScreen/guideWindow';
import type {LiveTvProgram} from '../src/services/jellyfin/liveTv';

const program = (
  id: string,
  startTime: number,
  endTime: number,
): LiveTvProgram => ({
  id,
  name: id,
  startTime,
  endTime,
});

describe('buildGuideCells', () => {
  it('clips programmes, fills gaps, and tiles empty channels', () => {
    const cells = buildGuideCells(
      ['clip', 'empty'],
      {clip: [program('before', -5, 2), program('after', 7, 15)]},
      0,
      10,
    );
    expect(
      cells.clip.map(({start, end, isGap}) => [start, end, isGap]),
    ).toEqual([
      [0, 2, false],
      [2, 7, true],
      [7, 10, false],
    ]);
    expect(cells.empty).toEqual([
      expect.objectContaining({
        start: 0,
        end: 10,
        title: 'No information',
        isGap: true,
      }),
    ]);
  });

  it('lets the later start win overlaps and still tiles the window', () => {
    const cells = buildGuideCells(
      ['ch'],
      {ch: [program('first', 0, 10), program('later', 4, 7)]},
      0,
      10,
    ).ch;
    expect(
      cells.map(({start, end, programId}) => [start, end, programId]),
    ).toEqual([
      [0, 4, 'first'],
      [4, 7, 'later'],
      [7, 10, 'first'],
    ]);
    expect(cells[0].start).toBe(0);
    expect(cells[cells.length - 1].end).toBe(10);
  });
});

describe('nextRange', () => {
  const current = {
    channelStart: 0,
    channelEnd: 20,
    timeStart: 100,
    timeEnd: 100 + GUIDE_WINDOW_MS,
  };
  it('returns null when the needed range is already loaded', () => {
    expect(
      nextRange(
        current,
        {channelStart: 2, channelEnd: 18, timeStart: 100, timeEnd: 200},
        100,
      ),
    ).toBeNull();
  });
  it('extends channel and time windows by their page sizes', () => {
    expect(
      nextRange(
        current,
        {
          channelStart: 0,
          channelEnd: 21,
          timeStart: 100,
          timeEnd: current.timeEnd + 1,
        },
        27,
      ),
    ).toEqual({
      channelStart: 0,
      channelEnd: 27,
      timeStart: 100,
      timeEnd: current.timeEnd + GUIDE_WINDOW_MS,
    });
    expect(
      nextRange(
        {...current, channelStart: 10},
        {
          channelStart: 9,
          channelEnd: 20,
          timeStart: 100,
          timeEnd: current.timeEnd,
        },
        100,
      )?.channelStart,
    ).toBe(10 - GUIDE_CHANNEL_PAGE < 0 ? 0 : 10 - GUIDE_CHANNEL_PAGE);
  });
});

describe('cellsForLoadedBlocks', () => {
  it('keeps a programme that crosses a block edge as one cell', () => {
    const cells = cellsForLoadedBlocks(
      'ch',
      [program('crossing', 8, 14)],
      [0, 10],
      10,
      0,
      20,
    );
    expect(
      cells.map(({start, end, isGap, programId}) => [
        start,
        end,
        isGap,
        programId,
      ]),
    ).toEqual([
      [0, 8, true, undefined],
      [8, 14, false, 'crossing'],
      [14, 20, true, undefined],
    ]);
  });

  it('builds separate runs around a block that has not loaded', () => {
    const cells = cellsForLoadedBlocks(
      'ch',
      [program('early', 2, 6), program('late', 22, 26)],
      [20, 0],
      10,
      0,
      30,
    );
    expect(cells.map(({start, end}) => [start, end])).toEqual([
      [0, 2],
      [2, 6],
      [6, 10],
      [20, 22],
      [22, 26],
      [26, 30],
    ]);
  });
});
