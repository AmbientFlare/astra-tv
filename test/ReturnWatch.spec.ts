import {getTraces, resetTraces} from '../src/services/logging/trace';
import {noteReturnKey, watchReturn} from '../src/services/telemetry/returnWatch';

const labels = () => getTraces().map(({label}) => label);
let frames: Array<() => void> = [];
const tick = () => {
  const due = frames;
  frames = [];
  due.forEach((run) => run());
};

beforeEach(() => {
  frames = [];
  global.requestAnimationFrame = ((run: () => void) =>
    frames.push(run)) as unknown as typeof requestAnimationFrame;
  watchReturn(false);
  resetTraces();
});

it('notes the first frames and only the first three presses after a return', () => {
  watchReturn(true);
  tick();
  expect(labels()).toEqual([]);
  tick();
  for (let i = 0; i < 5; i += 1) noteReturnKey();
  expect(labels()).toEqual([
    'return.frame',
    'return.key',
    'return.key',
    'return.key',
  ]);
  expect(getTraces()[1].detail).toMatch(/^n=1 ms=\d+$/);
});

it('says nothing about frames when none come, or when the viewer left again', () => {
  watchReturn(true);
  noteReturnKey();
  expect(labels()).toEqual(['return.key']);
  watchReturn(false);
  tick();
  tick();
  noteReturnKey();
  expect(labels()).toEqual(['return.key']);
});

it('ignores a foreground event that did not follow a departure', () => {
  watchReturn(true);
  resetTraces();
  watchReturn(true);
  tick();
  tick();
  expect(labels().filter((l) => l === 'return.frame')).toHaveLength(1);
});
