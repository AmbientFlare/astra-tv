import {t} from '../i18n';

/**
 * Duration formatting for music UI.
 *
 * Jellyfin measures time in "ticks" of 100 nanoseconds.
 */
export const TICKS_PER_SECOND = 10000000;

export const ticksToSeconds = (ticks?: number) =>
  ticks && ticks > 0 ? ticks / TICKS_PER_SECOND : 0;

/**
 * Track-length style: `3:24`, or `1:02:15` once past an hour. Minutes are only
 * zero-padded when there is an hour component, matching how track times are
 * conventionally written.
 */
export const formatTrackDuration = (ticks?: number): string => {
  const total = Math.floor(ticksToSeconds(ticks));

  if (!total) {
    return '--:--';
  }

  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const paddedSeconds = String(seconds).padStart(2, '0');

  return hours
    ? `${hours}:${String(minutes).padStart(2, '0')}:${paddedSeconds}`
    : `${minutes}:${paddedSeconds}`;
};

/**
 * Album/playlist total, written the way a listener would say it:
 * `1 hr 20 min`, `47 min`, `38 sec`.
 */
export const formatTotalRuntime = (ticks?: number): string => {
  const total = Math.floor(ticksToSeconds(ticks));

  if (!total) {
    return '';
  }

  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);

  if (!hours && !minutes) {
    return t('duration.seconds', {count: total});
  }

  if (!hours) {
    return t('duration.minutes', {count: minutes});
  }

  return minutes
    ? t('duration.hoursMinutes', {hours, minutes})
    : t('duration.hours', {count: hours});
};

const MAX_SHORT_RUNTIME_TICKS = 24 * 60 * 60 * TICKS_PER_SECOND;

export const isPlausibleRuntime = (ticks?: number): ticks is number =>
  typeof ticks === 'number' && ticks > 0 && ticks <= MAX_SHORT_RUNTIME_TICKS;

/**
 * Runtime for a stage or info strip: `2h 14m`, `47m`. Empty when unknown or
 * implausibly long (a badly probed file can report thousands of hours).
 */
export const formatRuntimeShort = (ticks?: number): string => {
  if (!isPlausibleRuntime(ticks)) {
    return '';
  }
  const minutes = Math.round(ticksToSeconds(ticks) / 60);
  if (!minutes) {
    return '';
  }
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours ? (rest ? `${hours}h ${rest}m` : `${hours}h`) : `${rest}m`;
};

/** Seconds -> `3:24`, for live playback position where ticks are not involved. */
export const formatSeconds = (seconds: number): string => {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return '0:00';
  }

  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const paddedSeconds = String(total % 60).padStart(2, '0');

  return hours
    ? `${hours}:${String(minutes).padStart(2, '0')}:${paddedSeconds}`
    : `${minutes}:${paddedSeconds}`;
};

/** Joins the non-empty parts of a metadata line with a middot. */
export const metaLine = (...parts: Array<string | number | undefined | null>) =>
  parts
    .filter((part) => part !== undefined && part !== null && part !== '')
    .join('  ·  ');
