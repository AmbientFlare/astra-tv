import {startTailnetIfEnabled} from '../tailnet';
import {Locale, readStoredLocale} from '../../i18n';
import {readOnboardingDone} from '../onboarding';
import {
  getUserPreferences,
  readServerProfiles,
  ServerProfile,
  UserPreferences,
} from '../storage';

export interface LaunchReads {
  /** Load the switch and remembered subnet routes before selecting a server. */
  routing: Promise<void>;
  profiles: Promise<ServerProfile[]>;
  storedLocale: Promise<Locale | null>;
  preferences: Promise<UserPreferences>;
  /** Rejects when storage fails: never read as a fresh install. */
  onboardingDone: Promise<boolean>;
}

let started: LaunchReads | null = null;

const read = (): LaunchReads => ({
  routing: startTailnetIfEnabled().catch(() => undefined),
  profiles: readServerProfiles(),
  storedLocale: readStoredLocale(),
  preferences: getUserPreferences(),
  onboardingDone: readOnboardingDone(),
});

/**
 * Starts the reads the navigator needs to pick the first screen, all at once,
 * while the theme is still being applied. Boot calls this, so the answers are
 * usually in by the time the navigator mounts.
 */
export const startLaunchReads = (): LaunchReads => {
  started = read();
  // Whoever takes them handles a failure; this only keeps a failed read that
  // is never taken from being reported as unhandled.
  started.profiles.catch(() => undefined);
  started.preferences.catch(() => undefined);
  started.onboardingDone.catch(() => undefined);
  return started;
};

/**
 * The started reads, handed over once; later calls (Retry, a language change)
 * read afresh. An early read that failed is read again rather than passed on.
 */
export const takeLaunchReads = (): LaunchReads => {
  const reads = started;
  started = null;
  if (!reads) {
    return read();
  }
  return {
    routing: reads.routing,
    profiles: reads.profiles.catch(() => readServerProfiles()),
    storedLocale: reads.storedLocale,
    preferences: reads.preferences.catch(() => getUserPreferences()),
    onboardingDone: reads.onboardingDone.catch(() => readOnboardingDone()),
  };
};
