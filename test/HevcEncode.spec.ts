import {
  isEncoderError,
  mayBeFailedHevcEncode,
} from '../src/services/playbackHealth/hevcEncode';

describe('telling a failed HEVC encode from other failures', () => {
  const converted = {
    playMethod: 'Transcode',
    outputVideoCodec: 'hevc',
    decodedFrames: 0,
  };

  it('suspects HEVC that never produced a frame', () => {
    expect(mayBeFailedHevcEncode(converted)).toBe(true);
  });

  it('suspects a server error once the copied part has run out', () => {
    const playing = {...converted, decodedFrames: 900};
    expect(
      mayBeFailedHevcEncode({
        ...playing,
        failure: {source: 'shaka', code: 1001, httpStatus: 500},
      }),
    ).toBe(true);
    expect(
      mayBeFailedHevcEncode({...playing, failure: {source: 'watchdog'}}),
    ).toBe(false);
    expect(
      mayBeFailedHevcEncode({
        ...playing,
        failure: {source: 'shaka', code: 1001, httpStatus: 404},
      }),
    ).toBe(false);
  });

  it('does not blame HEVC that already played for an empty reload', () => {
    const reload = {...converted, alreadyPlayed: true};
    expect(
      mayBeFailedHevcEncode({...reload, failure: {source: 'watchdog'}}),
    ).toBe(false);
    expect(mayBeFailedHevcEncode(reload)).toBe(false);
    expect(
      mayBeFailedHevcEncode({
        ...reload,
        failure: {source: 'shaka', code: 1001, httpStatus: 500},
      }),
    ).toBe(true);
  });

  it.each([
    [500, true],
    [404, false],
    [502, false],
    [504, false],
    [524, false],
    [undefined, false],
  ])('reads HTTP %s as an encoder error: %s', (httpStatus, expected) => {
    expect(isEncoderError({source: 'shaka', code: 1001, httpStatus})).toBe(
      expected,
    );
  });

  it('leaves direct play and H.264 alone', () => {
    expect(
      mayBeFailedHevcEncode({...converted, playMethod: 'DirectPlay'}),
    ).toBe(false);
    expect(
      mayBeFailedHevcEncode({...converted, outputVideoCodec: 'h264'}),
    ).toBe(false);
  });
});
