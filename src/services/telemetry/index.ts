import {initializeDeviceIdentity} from '../deviceIdentity';
import {getCapturedLogs} from '../logging';
import {setTraceSink, trace} from '../logging/trace';
import {TELEMETRY_ENABLED, TELEMETRY_ENDPOINT, TELEMETRY_TOKEN} from './config';
import {getTelemetrySession, makeEvent, TelemetryEvent} from './envelope';
import {readManualGate, setManualGate} from './manualGate';
import {TelemetryTransport} from './transport';
import {
  readCrashReportsEnabled,
  sendCrashReport,
  storeCrashReportsEnabled,
} from './crashReports';
import {installJsErrorCapture} from './jsErrors';
import {
  backgroundStats,
  readMonthlyInstallId,
  startStats,
  stopStats,
} from './playbackStats';
import {
  acknowledgeCrashTail,
  markActive,
  markCleanExit,
  persistCrashTail,
  prepareCrashTail,
  startCrashTailPersistence,
  stopCrashTailPersistence,
} from './crashTail';

export {getTelemetrySession, setTelemetrySession, scrubUrl} from './envelope';
let transport: TelemetryTransport | undefined;
let bootstrap: Promise<void> | undefined;
let reason = 'not-initialized';
let generation = 0;
// Public crash reports: the tail is kept, and sent after an unclean exit, but
// nothing streams. Never on together with operator telemetry.
let crashReports = false;
export const isTelemetryArmed = () => transport !== undefined;
// Set once the launch's crash capture is running, before the rest of
// telemetry starts: the tail is stored, but nothing is sent yet.
let earlyCapture = false;
interface HeldEvent {
  ev: string;
  detail?: Record<string, unknown>;
  urgent: boolean;
  ts: number;
}
// Launch events kept until telemetry starts. The launch is a few seconds, so
// this is far more than it needs; a flood beyond it is dropped.
const HELD_MAX = 200;
let held: HeldEvent[] | undefined;
const capturing = () => crashReports || earlyCapture || transport !== undefined;
/** The player's heartbeat runs for crash context even when nothing streams. */
export const isPlaybackSampling = capturing;
// Every trace rewrites the stored tail (crashTail coalesces the writes), so a
// native crash right after a seek still has the seek in it. The 30 s timer
// alone would lose the last actions, which are the ones that matter.
const persistNow = (): Promise<void> | undefined =>
  capturing() ? persistCrashTail(getTelemetrySession()) : undefined;
export const telemetryStatus = () => ({
  armed: isTelemetryArmed(),
  reason,
  counters: transport?.counters,
  gate: 'manual',
  interfaceDetail: [] as Array<{status: number}>,
});
const immediate = new Set([
  'playback.error',
  'shaka.load.error',
  'session.failed',
  'playback.stall',
  'report.error',
  'js.fatal',
]);
export const emit = (
  ev: string,
  detail?: Record<string, unknown>,
  urgent = false,
): void => {
  if (!transport) {
    if (held && held.length < HELD_MAX) {
      held.push({ev, detail, urgent, ts: Date.now()});
    }
    return;
  }
  try {
    transport.enqueue(makeEvent(ev, detail), urgent);
  } catch {
    /* isolated */
  }
};
export const emitError = (
  ev: string,
  detail: Record<string, unknown> = {},
): void => {
  if (!transport) {
    return;
  }
  try {
    emit(ev, {...detail, logs: getCapturedLogs().slice(-30)}, true);
  } catch {
    /* isolated */
  }
};
export const flushTelemetry = (): Promise<void> =>
  transport?.flush() ?? Promise.resolve();

type PriorTail = Awaited<ReturnType<typeof prepareCrashTail>>;
interface LaunchCapture {
  mode: 'off' | 'operator' | 'crash-reports';
  prior?: PriorTail;
}
let capture: Promise<LaunchCapture> | undefined;

const launchCapture = (): Promise<LaunchCapture> => {
  if (capture) {
    return capture;
  }
  installJsErrorCapture(persistNow);
  const mine = generation;
  capture = (async (): Promise<LaunchCapture> => {
    if (!TELEMETRY_ENABLED) {
      reason = 'disabled';
      return {mode: 'off'};
    }
    const configured = Boolean(TELEMETRY_ENDPOINT && TELEMETRY_TOKEN);
    const operator = configured && (await readManualGate());
    if (!operator) {
      reason = configured ? 'manual-off' : 'not-configured';
    }
    const wanted = operator || (await readCrashReportsEnabled());
    if (!wanted || mine !== generation) {
      return {mode: 'off'};
    }
    const prior = await prepareCrashTail();
    if (mine !== generation) {
      return {mode: 'off'};
    }
    earlyCapture = true;
    if (operator) {
      held = [];
    }
    // Every trace rewrites the stored tail; with operator telemetry it is
    // also an event, held until telemetry starts.
    setTraceSink((entry) => {
      if (operator) {
        emit(entry.label, {detail: entry.detail}, immediate.has(entry.label));
      }
      void persistNow();
    });
    startCrashTailPersistence(() => ({sid: getTelemetrySession()}));
    return {mode: operator ? 'operator' : 'crash-reports', prior};
  })().catch((): LaunchCapture => {
    reason = 'initialization-failed';
    return {mode: 'off'};
  });
  return capture;
};

/**
 * The part of telemetry that runs at launch: the fatal-error hook and the
 * stored crash tail, so a crash before Home has drawn is still kept. No
 * request is made and no identity is read; launch events are held in memory
 * until bootstrapTelemetry starts the rest.
 */
export const startCrashCapture = (): Promise<void> =>
  launchCapture().then(() => undefined);

const startCrashReports = (prior: PriorTail): void => {
  crashReports = true;
  void startStats({cleanExit: prior ? prior.cleanExit : null});
  if (!prior) {
    return;
  }
  // A clean exit is an ordinary close; only an unclean one is a crash.
  const delivered = prior.cleanExit
    ? Promise.resolve(true)
    : readMonthlyInstallId().then(
        (inst) => sendCrashReport(prior, inst),
        () => sendCrashReport(prior),
      );
  void delivered.then((ok) => {
    if (ok) {
      void acknowledgeCrashTail(prior.savedAtMs);
    }
  });
};

/**
 * The rest of telemetry, after Home has drawn: identity, the transport, the
 * launch's held events and the previous run's crash report. Starts the crash
 * capture first if launch did not.
 */
export const bootstrapTelemetry = (): Promise<void> => {
  if (bootstrap) {
    return bootstrap;
  }
  const mine = generation;
  bootstrap = (async () => {
    const {mode, prior} = await launchCapture();
    if (mode === 'off' || mine !== generation) {
      return;
    }
    if (mode === 'crash-reports') {
      startCrashReports(prior);
      return;
    }
    await initializeDeviceIdentity();
    if (mine !== generation) {
      return;
    }
    transport = new TelemetryTransport({
      onDelivered: (events: readonly TelemetryEvent[]) => {
        for (const event of events) {
          if (
            event.ev === 'app.crashtail' &&
            typeof event.d?.savedAtMs === 'number'
          ) {
            void acknowledgeCrashTail(event.d.savedAtMs);
          }
        }
      },
    });
    reason = 'manual-gate';
    const launch = held ?? [];
    held = undefined;
    for (const event of launch) {
      try {
        transport.enqueue(
          {...makeEvent(event.ev, event.detail), ts: event.ts},
          event.urgent,
        );
      } catch {
        /* isolated */
      }
    }
    emit(
      'app.start',
      {
        cleanExit: prior?.cleanExit ?? null,
        gateReason: reason,
        storageBackend: 'kepler-legacy',
      },
      true,
    );
    if (prior) {
      emit('app.crashtail', {...prior}, true);
    }
  })().catch(() => {
    reason = 'initialization-failed';
  });
  return bootstrap;
};

export const stopTelemetry = (): void => {
  generation += 1;
  crashReports = false;
  earlyCapture = false;
  capture = undefined;
  held = undefined;
  stopStats();
  setTraceSink(null);
  stopCrashTailPersistence();
  transport?.stop();
  transport = undefined;
  bootstrap = undefined;
  reason = 'manual-off';
};
// Enable on this installation only. Re-evaluating the gate is explicit, not
// something performed on the playback hot path. Disable takes effect immediately.
export const configureManualTelemetry = async (
  phrase: string,
): Promise<boolean> => {
  stopTelemetry();
  const enabled = await setManualGate(phrase);
  if (enabled) {
    await bootstrapTelemetry();
  }
  return enabled && isTelemetryArmed();
};
/** The Settings switch. Takes effect at once, either way. */
export const configureCrashReports = async (
  enabled: boolean,
): Promise<void> => {
  await storeCrashReportsEnabled(enabled);
  if (transport) {
    return;
  }
  stopTelemetry();
  if (enabled) {
    await bootstrapTelemetry();
  }
};
export {readCrashReportsEnabled} from './crashReports';

export const telemetryAppState = (active: boolean): void => {
  trace('app.state', active ? 'foreground' : 'background');
  if (!transport) {
    // Crash reports, or the launch before telemetry has started: the tail
    // is kept, and nothing is sent.
    if (!crashReports && !earlyCapture) {
      return;
    }
    if (active) {
      void markActive();
      startCrashTailPersistence(() => ({sid: getTelemetrySession()}));
    } else {
      stopCrashTailPersistence();
      void persistCrashTail(getTelemetrySession());
      void markCleanExit();
      if (crashReports) {
        backgroundStats();
      }
    }
    return;
  }
  if (active) {
    void markActive();
    startCrashTailPersistence(() => ({sid: getTelemetrySession()}));
    emit('app.foreground');
  } else {
    stopCrashTailPersistence();
    emit('app.background', undefined, true);
    void persistCrashTail(getTelemetrySession());
    void markCleanExit();
    void flushTelemetry();
  }
};
