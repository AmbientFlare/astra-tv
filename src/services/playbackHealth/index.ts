export interface PlaybackFailure {
  source:
    | 'native'
    | 'shaka'
    | 'mse'
    | 'watchdog'
    // A forced re-encode that produced neither a buffered range nor a frame
    // long past the point a healthy one has both. Distinct from 'watchdog' so
    // the logs say which timer reached the verdict.
    | 'decoder-dead-start'
    | 'early-end';
  code?: number;
  category?: number;
  severity?: number;
  httpStatus?: number;
  requestType?: number;
}

/** Allowlist metadata: never copy request URLs, headers, or response bodies. */
export const shakaFailure = (error: unknown): PlaybackFailure => {
  const detail = error as {
    code?: unknown;
    category?: unknown;
    severity?: unknown;
    data?: unknown[];
  } | null;
  const numeric = (value: unknown): number | undefined =>
    typeof value === 'number' && Number.isFinite(value) ? value : undefined;
  const failure: PlaybackFailure = {
    source: 'shaka',
    code: numeric(detail?.code),
    category: numeric(detail?.category),
    severity: numeric(detail?.severity),
  };
  const data = detail?.data;
  if (failure.code === 1001 && Array.isArray(data)) {
    const status = numeric(data[1]);
    if (
      status !== undefined &&
      Number.isInteger(status) &&
      status >= 100 &&
      status <= 599
    ) {
      failure.httpStatus = status;
    }
    const type = numeric(data[4]);
    if (
      type !== undefined &&
      Number.isInteger(type) &&
      type >= 0 &&
      type <= 8
    ) {
      failure.requestType = type;
    }
  }
  return failure;
};

export const formatPlaybackFailure = (failure: PlaybackFailure): string =>
  `source=${failure.source} code=${failure.code ?? '?'} category=${
    failure.category ?? '?'
  } severity=${failure.severity ?? '?'}` +
  (failure.httpStatus === undefined ? '' : ` http=${failure.httpStatus}`) +
  (failure.requestType === undefined
    ? ''
    : ` request=${
        failure.requestType === 0
          ? 'manifest'
          : failure.requestType === 1
          ? 'segment'
          : failure.requestType
      }`);

export const formatBufferingTime = (seconds?: number): string =>
  seconds !== undefined && Number.isFinite(seconds) && seconds >= 0
    ? `${seconds.toFixed(1)}s`
    : '—';

/** Only a decoder/media error warrants changing the requested codec policy. */
export const isMediaFailure = (failure: PlaybackFailure) =>
  (failure.source === 'native' && (failure.code === 3 || failure.code === 4)) ||
  (failure.source === 'shaka' && failure.category === 3);

/**
 * @param decoderRequiresConversion Set after a decoder error forced a retry.
 * @param subtitleBurnIn A burned-in subtitle can only be produced by encoding.
 * @param decoderRiskRequiresConversion Set ahead of the first attempt when the
 *   source is one this device's decoder is not trusted with and the server is
 *   permitted to re-encode -- see `shouldTranscodeForDecoder`.
 */
export const shouldForceVideoConversion = (
  decoderRequiresConversion: boolean,
  subtitleBurnIn: boolean,
  decoderRiskRequiresConversion = false,
) =>
  decoderRequiresConversion || subtitleBurnIn || decoderRiskRequiresConversion;

/**
 * Detect lack of forward progress only during active playback. Starting,
 * paused and intentionally completed sessions never spend the stall budget.
 * Buffer snapshots are logged by the caller to distinguish starvation/gaps.
 */
export class PlaybackHealthMonitor {
  private position = 0;
  private progressAt: number | null = null;
  constructor(private readonly timeoutMs = 30000) {}

  reset() {
    this.progressAt = null;
  }

  observe(now: number, position: number, active: boolean): boolean {
    if (!active || !Number.isFinite(position)) {
      this.reset();
      return false;
    }
    if (this.progressAt === null || Math.abs(position - this.position) > 0.25) {
      this.position = position;
      this.progressAt = now;
      return false;
    }
    if (now - this.progressAt < this.timeoutMs) {
      return false;
    }
    this.reset();
    return true;
  }
}

/** Automatic restarts allowed before the viewer is shown the error. */
export const MAX_PLAYBACK_RECOVERIES = 2;

/**
 * How long a recovered session must play before its restarts are forgiven.
 * Without this the budget lasts the whole session, so a live channel whose
 * source stalls at every ad break dies at the third one even when the first
 * two recovered hours earlier.
 */
export const RECOVERY_BUDGET_RESET_MS = 60_000;

export const shouldResetRecoveryBudget = (
  attempt: number,
  readyAtMs: number | null,
  now: number,
  progressing: boolean,
): boolean =>
  attempt > 0 &&
  progressing &&
  readyAtMs !== null &&
  now - readyAtMs >= RECOVERY_BUDGET_RESET_MS;

/**
 * A restart that itself fails to start spends one more attempt instead of
 * ending the session while attempts remain. A live source that stalled is
 * often still stalled for the first restart's whole load, and the next one
 * plays (seen on Pluto ad breaks).
 */
export const shouldRetryFailedRecovery = (
  reason: string,
  attempt: number,
): boolean => reason === 'recovery' && attempt < MAX_PLAYBACK_RECOVERIES;

export {
  MEDIA_BUFFER_BUDGET_BYTES,
  DEFAULT_BUFFER_BUDGET,
  computeBufferBudget,
  fitBufferBudget,
  MIN_FITTED_BUFFER_BEHIND,
  LIVE_REBUFFERING_GOAL,
  liveBufferBudget,
} from './bufferBudget';
export type {BufferBudget} from './bufferBudget';
export {
  decoderRiskWarning,
  DECODER_TRANSCODE_DEAD_START_MS,
  HEAVY_ANY_BITRATE_BPS,
  HEAVY_DYNAMIC_RANGE_BITRATE_BPS,
  serverConversionFailed,
  assessDecoderRisk,
  requiresServerConversion,
  shouldAbandonForcedDecoderTranscode,
  shouldTranscodeForDecoder,
  shouldTripForcedDecoderTranscode,
  shouldWarnAboutDecoderRisk,
  shouldWarnServerConverting,
  serverConvertingWarning,
} from './decoderRisk';
export type {DecoderRisk, DecoderRiskVerdict} from './decoderRisk';

const STREAM_ENGINE_ERROR = /^Stream engine error: (source=shaka [^\n]*)$/;

/**
 * Why a start failed before its first frame, in the same allowlisted shape as
 * formatPlaybackFailure. Never the error's message: server errors name the
 * request path, and some messages are translated or carry server text.
 */
export const formatStartFailure = (stage: string, error: unknown): string => {
  const raw = error as {name?: unknown; message?: unknown; status?: unknown};
  const message = typeof raw?.message === 'string' ? raw.message : '';
  const engine = STREAM_ENGINE_ERROR.exec(message);
  if (engine) {
    return `${engine[1]} stage=${stage}`;
  }
  if (!(error instanceof Error)) {
    const shaka = shakaFailure(error);
    if (shaka.code !== undefined) {
      return `${formatPlaybackFailure(shaka)} stage=${stage}`;
    }
  }
  const kind =
    error instanceof Error
      ? String(error.name)
          .replace(/[^A-Za-z]/g, '')
          .slice(0, 40) || 'Error'
      : typeof error;
  const status =
    typeof raw?.status === 'number' && Number.isInteger(raw.status)
      ? ` http=${raw.status}`
      : '';
  return `source=start stage=${stage} kind=${kind}${status}`;
};
