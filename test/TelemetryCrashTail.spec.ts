export {};

const mockStore = new Map<string, string>();
const mockGetItem = jest.fn(async (k: string) => mockStore.get(k) ?? null);
const mockSetItem = jest.fn(async (k: string, v: string) => {
  mockStore.set(k, v);
});
const mockRemoveItem = jest.fn(async (k: string) => {
  mockStore.delete(k);
});
jest.mock('../src/services/storageAdapter', () => ({
  getItem: mockGetItem,
  setItem: mockSetItem,
  removeItem: mockRemoveItem,
}));
jest.mock('../src/services/logging/trace', () => ({
  getTraces: () => [{label: 'x', detail: 'token=secret', atMs: Date.now()}],
}));
jest.mock('../src/services/telemetry/envelope', () => ({
  scrubText: (s: string) => s.replace('secret', 'REDACTED'),
}));

describe('crash tail', () => {
  beforeEach(() => {
    jest.resetModules();
    mockStore.clear();
    jest.clearAllMocks();
  });
  it('persists scrubbed traces and returns prior tail once', async () => {
    mockStore.set(
      'astra.telemetry.crashtail.v1',
      JSON.stringify({
        traces: [{label: 'old', detail: 'd', atMs: Date.now()}],
        savedAtMs: Date.now(),
      }),
    );
    const api = require('../src/services/telemetry/crashTail');
    const prior = await api.prepareCrashTail();
    expect(prior.traces[0].label).toBe('old');
    await api.persistCrashTail('sid');
    expect(
      JSON.parse(mockStore.get('astra.telemetry.crashtail.v1')!).traces[0]
        .detail,
    ).toContain('REDACTED');
  });
  describe('telling a stick that lost power from a crash', () => {
    const clock = global as unknown as {nativePerformanceNow?: () => number};
    const saveAt = async (bootMs?: number) => {
      clock.nativePerformanceNow =
        bootMs === undefined ? undefined : () => bootMs;
      await require('../src/services/telemetry/crashTail').persistCrashTail();
      jest.resetModules();
    };
    const launchAt = async (bootMs?: number) => {
      clock.nativePerformanceNow =
        bootMs === undefined ? undefined : () => bootMs;
      const prior =
        await require('../src/services/telemetry/crashTail').prepareCrashTail();
      jest.resetModules();
      return prior;
    };
    afterEach(() => {
      delete clock.nativePerformanceNow;
    });
    it('marks a tail saved before the stick restarted', async () => {
      await saveAt(5_000_000);
      expect((await launchAt(40_000)).ctx.rebooted).toBe(true);
    });
    it('keeps the answer when the report waits for a later launch', async () => {
      await saveAt(5_000_000);
      await launchAt(40_000);
      expect((await launchAt(9_000_000)).ctx.rebooted).toBe(true);
    });
    it('marks a relaunch without a restart', async () => {
      await saveAt(5_000_000);
      expect((await launchAt(5_030_000)).ctx.rebooted).toBe(false);
    });
    it('says nothing without a boot clock', async () => {
      await saveAt();
      expect((await launchAt()).ctx).not.toHaveProperty('rebooted');
    });
  });
  it('acknowledges only matching pending tail', async () => {
    const api = require('../src/services/telemetry/crashTail');
    const savedAtMs = Date.now();
    mockStore.set(
      'astra.telemetry.crashtail.v1',
      JSON.stringify({traces: [], savedAtMs}),
    );
    await api.prepareCrashTail();
    await api.acknowledgeCrashTail(savedAtMs);
    expect(mockStore.has('astra.telemetry.crashtail.pending.v1')).toBe(false);
  });
});
