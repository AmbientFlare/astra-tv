import {validationEvent} from '../src/services/telemetry/validation';
import {
  installMetricSink,
  finishRequest,
  drainRequests,
} from '../src/services/telemetry/metrics';

it('limits validation to anonymous scalar measurements', () => {
  const record = validationEvent(
    '2026121419',
    'playback.decision',
    {
      title: 'private',
      itemId: 'secret',
      url: 'private',
      token: 'secret',
      password: 'secret',
      logs: ['private'],
      detail: 'private',
      height: 1080,
      width: Infinity,
      videoCodec: 'hevc',
      outputAudioCodec: 'private',
      playMethod: 'DirectStream',
      subtitleBurnIn: true,
    },
    15,
  );
  expect(record).toEqual({
    v: 1,
    ts: 15,
    inst: 'validation',
    build: '2026121419',
    ev: 'playback.decision',
    d: {
      height: 1080,
      videoCodec: 'hevc',
      playMethod: 'DirectStream',
      subtitleBurnIn: true,
    },
  });
  expect(validationEvent('2026121419', 'app.crashtail')).toBeUndefined();
  expect(validationEvent('bad', 'hb')).toBeUndefined();
});
it('drains only request counts and times once per interval', () => {
  const sink = jest.fn();
  installMetricSink(sink);
  try {
    for (const result of [
      'completed',
      'failures',
      'cancelled',
      'timeouts',
    ] as const)
      finishRequest(Date.now() - 10, true, result);
    drainRequests();
    drainRequests();
    expect(sink).toHaveBeenCalledTimes(1);
    expect(sink).toHaveBeenCalledWith(
      'request.summary',
      expect.objectContaining({
        completed: 1,
        failures: 1,
        cancelled: 1,
        timeouts: 1,
        routed: 4,
      }),
    );
  } finally {
    installMetricSink();
  }
});

it('keeps native card counters without view identity or artwork details', () => {
  expect(
    validationEvent('2026121422', 'card.summary', {
      loadAttempts: 3,
      staleCallbacks: 1,
      target: 42,
      imageUrl: 'private',
      activeCards: Infinity,
    })?.d,
  ).toEqual({loadAttempts: 3, staleCallbacks: 1});
});
