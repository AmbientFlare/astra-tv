/**
 * Crash capture starts at launch; the rest of telemetry waits for Home.
 * A crash in the first seconds still lands in the stored tail, and launch
 * events are held in memory and sent, with their own times, once telemetry
 * has started. Nothing is sent and no identity is read before then.
 */
export {};

const mockGate = {operator: true, crashReports: true};
const mockEnqueued: Array<{ev: string; ts: number}> = [];
const mockTransports: unknown[] = [];

jest.mock('../src/services/telemetry/config', () => ({
  TELEMETRY_ENDPOINT: 'https://telemetry.invalid/ingest',
  TELEMETRY_TOKEN: 'test-token',
  TELEMETRY_ENABLED: true,
  TELEMETRY_SCHEMA_VERSION: 1,
}));
jest.mock('../src/services/telemetry/manualGate', () => ({
  readManualGate: jest.fn(async () => mockGate.operator),
  setManualGate: jest.fn(async () => true),
}));
jest.mock('../src/services/telemetry/crashReports', () => ({
  readCrashReportsEnabled: jest.fn(async () => mockGate.crashReports),
  storeCrashReportsEnabled: jest.fn(async () => undefined),
  sendCrashReport: jest.fn(async () => true),
}));
jest.mock('../src/services/telemetry/playbackStats', () => ({
  backgroundStats: jest.fn(),
  readMonthlyInstallId: jest.fn(async () => '0123456789abcdef'),
  startStats: jest.fn(async () => undefined),
  stopStats: jest.fn(),
}));
jest.mock('../src/services/telemetry/jsErrors', () => ({
  installJsErrorCapture: jest.fn(),
}));
jest.mock('../src/services/deviceIdentity', () => ({
  initializeDeviceIdentity: jest.fn(async () => undefined),
}));
jest.mock('../src/services/telemetry/envelope', () => ({
  getTelemetrySession: () => 'session-1',
  setTelemetrySession: jest.fn(),
  scrubUrl: (url: string) => url,
  makeEvent: (ev: string, d?: Record<string, unknown>) => ({
    ev,
    d,
    ts: Date.now(),
  }),
}));
jest.mock('../src/services/telemetry/transport', () => ({
  TelemetryTransport: jest.fn().mockImplementation(() => {
    const transport = {
      counters: {queued: 0, sent: 0, dropped: 0, failed: 0},
      enqueue: jest.fn((event: {ev: string; ts: number}) =>
        mockEnqueued.push(event),
      ),
      stop: jest.fn(),
      flush: jest.fn(async () => undefined),
    };
    mockTransports.push(transport);
    return transport;
  }),
}));
jest.mock('../src/services/telemetry/crashTail', () => ({
  acknowledgeCrashTail: jest.fn(async () => undefined),
  markActive: jest.fn(async () => undefined),
  markCleanExit: jest.fn(async () => undefined),
  persistCrashTail: jest.fn(async () => undefined),
  prepareCrashTail: jest.fn(async () => ({
    traces: [{label: 'js.fatal', detail: 'x', atMs: 1}],
    savedAtMs: 7,
    cleanExit: false,
  })),
  startCrashTailPersistence: jest.fn(),
  stopCrashTailPersistence: jest.fn(),
}));

const load = () => ({
  telemetry: require('../src/services/telemetry'),
  trace: require('../src/services/logging/trace'),
  crashTail: require('../src/services/telemetry/crashTail'),
  jsErrors: require('../src/services/telemetry/jsErrors'),
  identity: require('../src/services/deviceIdentity'),
  crashReports: require('../src/services/telemetry/crashReports'),
  stats: require('../src/services/telemetry/playbackStats'),
});

beforeEach(() => {
  jest.resetModules();
  jest.clearAllMocks();
  mockEnqueued.length = 0;
  mockTransports.length = 0;
  mockGate.operator = true;
  mockGate.crashReports = true;
});

describe('crash capture at launch', () => {
  it('records crashes from launch without sending or reading identity', async () => {
    const m = load();
    await m.telemetry.startCrashCapture();

    expect(m.jsErrors.installJsErrorCapture).toHaveBeenCalledTimes(1);
    expect(m.crashTail.prepareCrashTail).toHaveBeenCalledTimes(1);
    expect(m.crashTail.startCrashTailPersistence).toHaveBeenCalledTimes(1);
    expect(m.identity.initializeDeviceIdentity).not.toHaveBeenCalled();
    expect(mockTransports).toHaveLength(0);
    expect(m.crashReports.sendCrashReport).not.toHaveBeenCalled();

    m.trace.trace('launch.step', 'home');
    expect(m.crashTail.persistCrashTail).toHaveBeenCalled();
  });

  it('holds launch events and sends them with their own times once telemetry starts', async () => {
    const m = load();
    await m.telemetry.startCrashCapture();
    const heldAt = Date.now();
    m.telemetry.emit('launch.held', {step: 1});
    m.trace.trace('launch.traced', 'x');
    expect(mockEnqueued).toHaveLength(0);

    await m.telemetry.bootstrapTelemetry();

    const names = mockEnqueued.map((event) => event.ev);
    expect(names).toEqual(
      expect.arrayContaining([
        'launch.held',
        'launch.traced',
        'app.start',
        'app.crashtail',
      ]),
    );
    expect(names.indexOf('launch.held')).toBeLessThan(
      names.indexOf('app.start'),
    );
    const held = mockEnqueued.find((event) => event.ev === 'launch.held')!;
    expect(held.ts).toBeLessThanOrEqual(heldAt + 5);
    // The launch's tail is read once, by the capture, and reported once.
    expect(m.crashTail.prepareCrashTail).toHaveBeenCalledTimes(1);
    expect(names.filter((name) => name === 'app.crashtail')).toHaveLength(1);
  });

  it('stores the note of a chosen exit before the app closes', async () => {
    mockGate.operator = false;
    const m = load();
    await m.telemetry.startCrashCapture();
    let stored: () => void = () => undefined;
    m.crashTail.persistCrashTail.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          stored = resolve;
        }),
    );
    let done = false;
    const exit = m.telemetry.telemetryExit().then(() => {
      done = true;
    });
    await Promise.resolve();
    expect(m.trace.getTraces().slice(-1)[0].label).toBe('app.exit');
    expect(done).toBe(false);
    stored();
    await exit;
    expect(done).toBe(true);
  });

  it('does not hold up an exit when storage never answers', async () => {
    mockGate.operator = false;
    const m = load();
    await m.telemetry.startCrashCapture();
    m.crashTail.persistCrashTail.mockImplementation(
      () => new Promise<void>(() => undefined),
    );
    const from = Date.now();
    await m.telemetry.telemetryExit();
    expect(Date.now() - from).toBeLessThan(1000);
  });

  it('keeps the held events bounded', async () => {
    const m = load();
    await m.telemetry.startCrashCapture();
    for (let index = 0; index < 500; index += 1) {
      m.telemetry.emit('launch.flood');
    }
    await m.telemetry.bootstrapTelemetry();
    const flood = mockEnqueued.filter((event) => event.ev === 'launch.flood');
    expect(flood.length).toBeGreaterThan(0);
    expect(flood.length).toBeLessThanOrEqual(200);
  });

  it('sends the crash report after launch when only crash reports are on', async () => {
    mockGate.operator = false;
    const m = load();
    await m.telemetry.startCrashCapture();
    expect(m.crashTail.prepareCrashTail).toHaveBeenCalledTimes(1);
    expect(m.crashReports.sendCrashReport).not.toHaveBeenCalled();
    m.telemetry.emit('launch.held');

    await m.telemetry.bootstrapTelemetry();
    await new Promise((resolve) => setImmediate(resolve));

    expect(m.crashReports.sendCrashReport).toHaveBeenCalledTimes(1);
    expect(m.stats.startStats).toHaveBeenCalledWith({cleanExit: false});
    expect(m.crashTail.prepareCrashTail).toHaveBeenCalledTimes(1);
    expect(mockTransports).toHaveLength(0);
    expect(mockEnqueued).toHaveLength(0);
  });

  it('captures nothing when telemetry and crash reports are both off', async () => {
    mockGate.operator = false;
    mockGate.crashReports = false;
    const m = load();
    await m.telemetry.startCrashCapture();
    m.trace.trace('launch.step', 'home');
    await m.telemetry.bootstrapTelemetry();

    expect(m.crashTail.prepareCrashTail).not.toHaveBeenCalled();
    expect(m.crashTail.persistCrashTail).not.toHaveBeenCalled();
    expect(mockTransports).toHaveLength(0);
  });
});

it('keeps validation anonymous, samples without a visible overlay and stops in background', async () => {
  jest.useFakeTimers();
  jest.doMock('../src/services/telemetry/operator.generated', () => ({
    validationBuild: '2026121420',
  }));
  const m = load();
  try {
    await m.telemetry.startCrashCapture();
    await m.telemetry.bootstrapTelemetry();
    m.trace.trace('home.fullyDrawn', 'ready');
    m.telemetry.emit('playback.decision', {
      title: 'sensitive',
      itemId: 'private',
      width: 1280,
    });
    m.telemetry.emit('app.crashtail', {logs: ['sensitive']});
    jest.advanceTimersByTime(15000);
    expect(mockEnqueued.map((x) => x.ev)).toEqual([
      'app.start',
      'home.fullyDrawn',
      'playback.decision',
      'resources',
    ]);
    expect(JSON.stringify(mockEnqueued)).not.toMatch(
      /sensitive|private|session-1/,
    );
    expect(m.identity.initializeDeviceIdentity).not.toHaveBeenCalled();
    expect(m.crashTail.prepareCrashTail).not.toHaveBeenCalled();
    expect(m.stats.startStats).not.toHaveBeenCalled();
    m.telemetry.telemetryAppState(false);
    const pausedCount = mockEnqueued.length;
    jest.advanceTimersByTime(60000);
    expect(mockEnqueued).toHaveLength(pausedCount);
    m.telemetry.telemetryAppState(true);
    jest.advanceTimersByTime(15000);
    expect(mockEnqueued.at(-1)?.ev).toBe('resources');
  } finally {
    m.telemetry.stopTelemetry();
    jest.dontMock('../src/services/telemetry/operator.generated');
    jest.useRealTimers();
  }
});

it('keeps the personal diagnostics build offline and filters sensitive detail', async () => {
  const writes: string[] = [];
  jest.doMock('../src/services/storageAdapter', () => ({
    getItem: async () => null,
    setItem: async (_key: string, value: string) => {
      writes.push(value);
    },
  }));
  jest.doMock('../src/services/telemetry/operator.generated', () => ({
    validationBuild: '2026121515',
    localOnly: true,
  }));
  mockTransports.length = 0;
  const m = load();
  try {
    await m.telemetry.startCrashCapture();
    await m.telemetry.bootstrapTelemetry();
    m.trace.trace('nav', 'Player depth=3');
    m.trace.trace('nav', 'private?token=secret');
    m.telemetry.emit('hb', {pos: 99, url: 'private', password: 'secret'});
    await m.telemetry.flushTelemetry();
    expect(writes.join('')).toContain('Player depth=3');
    expect(writes.join('')).toContain('"pos":99');
    expect(writes.join('')).not.toMatch(/private|secret/);
    expect(mockTransports).toHaveLength(0);
    expect(m.telemetry.telemetryStatus().reason).toBe('on-device only');
  } finally {
    m.telemetry.stopTelemetry();
    jest.dontMock('../src/services/storageAdapter');
    jest.dontMock('../src/services/telemetry/operator.generated');
  }
});
