import type {PlaybackFailure} from './index';

/**
 * Servers that could not encode HEVC but did encode H.264, for this run of the
 * app. Not kept on disk: a server's settings can change, and asking again costs
 * one failed start.
 *
 * Jellyfin encodes to the first codec a request names, even when "Allow
 * encoding in HEVC format" is off, so a graphics card without an HEVC encoder
 * fails outright instead of falling back (#148).
 */
const failedServers = new Set<string>();

export const noteHevcEncodeFailure = (serverKey: string) => {
  failedServers.add(serverKey);
};

export const cannotEncodeHevc = (serverKey: string) =>
  failedServers.has(serverKey);

/** For tests. */
export const resetHevcEncodeFailures = () => failedServers.clear();

/**
 * Jellyfin answers 500 when its encoder exits with an error. A timeout, or a
 * proxy's 502 to 524, only says the server or the network was slow.
 */
export const isEncoderError = (failure?: PlaybackFailure) =>
  failure?.httpStatus === 500;

/**
 * Whether a failed stream may have died because the server could not encode
 * HEVC. The player cannot see whether a stream was copied or converted, so any
 * HEVC the server delivered counts; naming H.264 first does not stop a copy.
 * This is enough to retry one title. Remembering the server takes
 * isEncoderError.
 *
 * @param alreadyPlayed Whether the same request already produced a picture for
 * this title. A reload that then gets nothing is a slow server or network.
 * @param failure Absent when the load itself was turned down.
 */
export const mayBeFailedHevcEncode = ({
  playMethod,
  outputVideoCodec,
  decodedFrames,
  alreadyPlayed = false,
  failure,
}: {
  playMethod?: string;
  outputVideoCodec?: string;
  decodedFrames: number;
  alreadyPlayed?: boolean;
  failure?: PlaybackFailure;
}) =>
  playMethod === 'Transcode' &&
  outputVideoCodec?.toLowerCase() === 'hevc' &&
  ((decodedFrames === 0 && !alreadyPlayed) || isEncoderError(failure));
