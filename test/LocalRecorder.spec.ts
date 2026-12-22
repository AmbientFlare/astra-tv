import {
  LocalRecorder,
  readLocalPages,
} from '../src/services/telemetry/localRecorder';
import {setItem} from '../src/services/storageAdapter';

const mockData = new Map<string, string>();
jest.mock('../src/services/storageAdapter', () => ({
  getItem: async (key: string) => mockData.get(key) ?? null,
  setItem: jest.fn(async (key: string, value: string) => {
    mockData.set(key, value);
  }),
}));
const sample = (ts: number) => ({
  v: 1,
  build: '2026121515',
  ts,
  inst: 'local',
  ev: 'hb',
});
beforeEach(() => mockData.clear());
it('rotates bounded pages across restarts in chronological order', async () => {
  for (let i = 0; i < 68; i++) {
    const recorder = new LocalRecorder();
    recorder.enqueue(sample(i));
    await recorder.flush();
    recorder.stop();
  }
  const times: number[] = [];
  await readLocalPages(async (page) => {
    times.push(JSON.parse(page).ts);
  });
  expect(times).toEqual(Array.from({length: 64}, (_, i) => i + 4));
  expect(mockData.size).toBe(65);
});
it('bounds oversized events and isolates storage failures', async () => {
  const recorder = new LocalRecorder();
  recorder.enqueue({...sample(0), d: {value: 'x'.repeat(9000)}});
  (setItem as jest.Mock).mockRejectedValueOnce(new Error('full'));
  recorder.enqueue(sample(1));
  await recorder.flush();
  expect(recorder.counters).toMatchObject({failed: 1, dropped: 2, queued: 0});
  recorder.enqueue(sample(2));
  await recorder.flush();
  expect(mockData.size).toBe(2);
});
