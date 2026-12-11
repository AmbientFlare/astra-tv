import {act, renderHook} from '@testing-library/react-native';
import {
  HERO_INTERVAL_MS,
  useHeroRotation,
} from '../src/screens/HomeScreen/useHeroRotation';

const ready = () => true;

const advance = (ms: number) =>
  act(() => {
    jest.advanceTimersByTime(ms);
  });

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it('advances every 10 seconds, not before', () => {
  expect(HERO_INTERVAL_MS).toBe(10000);
  const {result} = renderHook(() =>
    useHeroRotation(10, {active: true, isReady: ready}),
  );
  advance(HERO_INTERVAL_MS - 1);
  expect(result.current.index).toBe(0);
  advance(1);
  expect(result.current.index).toBe(1);
});

it('restarts the count on a key press', () => {
  const {result} = renderHook(() =>
    useHeroRotation(10, {active: true, isReady: ready}),
  );
  advance(7000);
  act(() => result.current.touch());
  advance(HERO_INTERVAL_MS - 1);
  expect(result.current.index).toBe(0);
  advance(1);
  expect(result.current.index).toBe(1);
});

it('pauses while hidden and resumes on the same title with a fresh count', () => {
  const {result, rerender} = renderHook(
    ({active}: {active: boolean}) =>
      useHeroRotation(10, {active, isReady: ready}),
    {initialProps: {active: true}},
  );
  advance(4000);
  rerender({active: false});
  advance(16000);
  rerender({active: true});
  expect(result.current.index).toBe(0);
  advance(HERO_INTERVAL_MS - 1);
  expect(result.current.index).toBe(0);
  advance(1);
  expect(result.current.index).toBe(1);
});

it('wraps from the last title to the first', () => {
  const {result} = renderHook(() =>
    useHeroRotation(10, {active: true, isReady: ready}),
  );
  for (let step = 0; step < 9; step++) {
    advance(10000);
  }
  expect(result.current.index).toBe(9);
  advance(10000);
  expect(result.current.index).toBe(0);
});

it('waits on the current title until the next one is ready', () => {
  const {result} = renderHook(() =>
    useHeroRotation(10, {active: true, isReady: () => false}),
  );
  advance(20000);
  expect(result.current.index).toBe(0);
  act(() => result.current.markReady(1));
  expect(result.current.index).toBe(1);
});

it('moves on at once with next() and restarts the count', () => {
  const {result} = renderHook(() =>
    useHeroRotation(10, {active: true, isReady: ready}),
  );
  advance(5000);
  act(() => result.current.next());
  expect(result.current.index).toBe(1);
  advance(HERO_INTERVAL_MS - 1);
  expect(result.current.index).toBe(1);
  advance(1);
  expect(result.current.index).toBe(2);
});

it('never moves with a single title', () => {
  const {result} = renderHook(() =>
    useHeroRotation(1, {active: true, isReady: ready}),
  );
  advance(100000);
  act(() => result.current.next());
  expect(result.current.index).toBe(0);
});
