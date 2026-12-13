import {bootstrapTelemetry, emit} from '../src/services/telemetry';
import {getContainerSupport} from '../src/services/mediaCapabilities';
import {getNativeParsingSupport} from '../src/services/mediaCapabilities/nativeParsing';
import {getHdrSupport} from '../src/services/mediaCapabilities/hdr';
import {getDeliveryRouteSupport} from '../src/services/mediaCapabilities/deliveryRoute';
import {startDiagnostics} from '../src/services/startup/diagnostics';

jest.mock('../src/services/telemetry', () => ({
  bootstrapTelemetry: jest.fn(async () => undefined),
  emit: jest.fn(),
}));
jest.mock('../src/services/mediaCapabilities', () => ({
  getContainerSupport: jest.fn(async () => ({
    results: {},
    probeSucceeded: true,
    controlsFailed: false,
    alwaysTrue: false,
  })),
}));
jest.mock('../src/services/mediaCapabilities/nativeParsing', () => ({
  getNativeParsingSupport: jest.fn(async () => ({probeSucceeded: true})),
}));
jest.mock('../src/services/mediaCapabilities/hdr', () => ({
  flattenHdrSupport: jest.fn(() => ({})),
  getHdrSupport: jest.fn(async () => ({})),
}));
jest.mock('../src/services/mediaCapabilities/deliveryRoute', () => ({
  flattenDeliveryRouteSupport: jest.fn(() => ({})),
  getDeliveryRouteSupport: jest.fn(async () => ({})),
}));

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => jest.clearAllMocks());

it('sets up telemetry, then reports what the platform can play', async () => {
  let ready!: () => void;
  jest.mocked(bootstrapTelemetry).mockReturnValueOnce(
    new Promise<void>((resolve) => {
      ready = resolve;
    }),
  );
  startDiagnostics();
  expect(bootstrapTelemetry).toHaveBeenCalledTimes(1);
  await settle();
  // The probes wait for telemetry, so its gate is decided first.
  expect(getContainerSupport).not.toHaveBeenCalled();

  ready();
  await settle();
  expect(getContainerSupport).toHaveBeenCalled();
  expect(getNativeParsingSupport).toHaveBeenCalled();
  expect(getHdrSupport).toHaveBeenCalled();
  expect(getDeliveryRouteSupport).toHaveBeenCalled();
  expect(jest.mocked(emit).mock.calls.map(([event]) => event)).toEqual([
    'media.containers',
    'media.nativeParsing',
    'media.hdr',
    'media.deliveryRoute',
  ]);
});

it('never rejects when a probe fails', async () => {
  jest
    .mocked(getContainerSupport)
    .mockRejectedValueOnce(new Error('no media source'));
  expect(() => startDiagnostics()).not.toThrow();
  await settle();
  expect(emit).not.toHaveBeenCalled();
});

it('always checks what the stick can play, even when telemetry fails to start', async () => {
  // The player reads these answers; telemetry only decides whether they
  // are also sent.
  jest
    .mocked(bootstrapTelemetry)
    .mockReturnValueOnce(Promise.reject(new Error('telemetry down')));
  startDiagnostics();
  await settle();
  await settle();
  expect(getContainerSupport).toHaveBeenCalled();
  expect(getNativeParsingSupport).toHaveBeenCalled();
  expect(getHdrSupport).toHaveBeenCalled();
  expect(getDeliveryRouteSupport).toHaveBeenCalled();
});
