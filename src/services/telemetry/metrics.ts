// Aggregate HTTP results in constant space. No URL, headers, payload or
// identifying information is passed into these counters.
import operator from './operator.generated';
export const localOnly = (operator as {localOnly?: boolean}).localOnly === true;
export const validationBuild = (operator as {validationBuild?: string})
  .validationBuild;
export const validationSampleMs =
  ((operator as {sampleSeconds?: number}).sampleSeconds ?? 15) * 1000;
type Sink = (event: string, fields?: Record<string, unknown>) => void;
let sink: Sink | undefined;
export const installMetricSink = (next?: Sink) => {
  sink = next;
};
export const metric = (event: string, data?: Record<string, unknown>) => {
  try {
    sink?.(event, data);
  } catch {
    /* Metrics cannot affect playback. */
  }
};
const empty = () => ({
  completed: 0,
  failures: 0,
  cancelled: 0,
  timeouts: 0,
  routed: 0,
  durationMs: 0,
  maxMs: 0,
});
let counts = empty();
export const finishRequest = (
  start: number,
  routed: boolean,
  outcome: 'completed' | 'failures' | 'cancelled' | 'timeouts',
) => {
  const elapsed = Math.max(0, Date.now() - start);
  counts[outcome]++;
  if (routed) counts.routed++;
  counts.durationMs += elapsed;
  counts.maxMs = Math.max(counts.maxMs, elapsed);
};
export const drainRequests = () => {
  const result = counts;
  counts = empty();
  if (result.completed + result.failures + result.timeouts + result.cancelled)
    metric('request.summary', result);
};
