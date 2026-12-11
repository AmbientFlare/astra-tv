import {chapterTarget} from '../src/screens/PlayerScreen/overlay/chapters';

const chapters = [
  {name: 'A', startSec: 0},
  {name: 'B', startSec: 100},
  {name: 'C', startSec: 200},
];

describe('chapterTarget', () => {
  it('returns null with no chapters', () => {
    expect(chapterTarget([], 50, 1)).toBeNull();
    expect(chapterTarget([], 50, -1)).toBeNull();
  });

  it('forward jumps to the next chapter start', () => {
    expect(chapterTarget(chapters, 50, 1)).toBe(100);
    expect(chapterTarget(chapters, 100, 1)).toBe(200);
  });

  it('forward skips a start less than 0.5 s ahead', () => {
    expect(chapterTarget(chapters, 99.6, 1)).toBe(200);
    expect(chapterTarget(chapters, 99.4, 1)).toBe(100);
  });

  it('forward in the last chapter returns null', () => {
    expect(chapterTarget(chapters, 250, 1)).toBeNull();
  });

  it('rewind more than 3 s into a chapter goes to its start', () => {
    expect(chapterTarget(chapters, 104, -1)).toBe(100);
  });

  it('rewind within 3 s of a chapter start goes to the previous one', () => {
    expect(chapterTarget(chapters, 102, -1)).toBe(0);
    expect(chapterTarget(chapters, 203, -1)).toBe(100);
  });

  it('rewind in the first chapter goes to 0', () => {
    expect(chapterTarget(chapters, 2, -1)).toBe(0);
    expect(chapterTarget(chapters, 50, -1)).toBe(0);
  });

  it('rewind before the first chapter start goes to 0', () => {
    expect(chapterTarget([{name: 'A', startSec: 10}], 5, -1)).toBe(0);
  });

  it('sorts chapters defensively and leaves the input alone', () => {
    const shuffled = [chapters[2], chapters[0], chapters[1]];
    expect(chapterTarget(shuffled, 50, 1)).toBe(100);
    expect(chapterTarget(shuffled, 150, -1)).toBe(100);
    expect(shuffled[0].name).toBe('C');
  });
});
