import {useEffect} from 'react';
import {decideLaunchFlow, LaunchFlow} from '../services/onboarding';
import {readServerProfiles, ServerProfile} from '../services/storage';
import type {ServerCapabilities} from '../services/serverCapabilities/types';
import type {OnboardingFlow} from '../screens/Onboarding/flow';
import type {SplashHoldInput} from './useSplashHold';

/**
 * Which onboarding the navigator shows, and where the launch splash lands.
 * The rules themselves are decideLaunchFlow's (services/onboarding); this
 * maps them onto the navigator's state.
 */

/** Onboarding shown in place of the app while there is no current server. */
export interface SetupFlow {
  flow: 'fresh' | 'pickServer';
  /** Listed first on the server page. */
  savedProfiles: ServerProfile[];
}

/** Newest first, the order the server page lists saved sign-ins in. */
export const byLastUsed = (profiles: ServerProfile[]) =>
  [...profiles].sort((left, right) => right.lastUsed - left.lastUsed);

/** The onboarding a launch without a current server opens on, if any. */
export const setupFlowFor = (
  flow: LaunchFlow,
  profiles: ServerProfile[],
): SetupFlow | null =>
  flow === 'fresh' || flow === 'pickServer'
    ? {flow, savedProfiles: byLastUsed(profiles)}
    : null;

/**
 * What Home still has to ask about the signed-in server, or null when Home
 * shows (also while the server's record is still being read, if the personal
 * questions are done). A signed-in server means at least one saved profile.
 */
export const questionsAtHome = (
  onboardingDone: boolean,
  capabilities: ServerCapabilities | null,
): Extract<OnboardingFlow, 'questions' | 'serverQuestions'> | null => {
  const flow = decideLaunchFlow({
    profiles: 1,
    onboardingDone,
    hasCurrentServer: true,
    serverSetupDone: capabilities ? capabilities.serverSetupDone : null,
  });
  return flow === 'questions' || flow === 'serverQuestions' ? flow : null;
};

export interface LandingInput {
  /** The launch reads are still out. */
  loading: boolean;
  bootstrapFailed: boolean;
  setupFlow: SetupFlow | null;
  /**
   * A startup library is still being resolved (behind a spinner); it ends on
   * the library or, when that library is gone, on Home.
   */
  startupPending: boolean;
  /** Home itself would show now: signed in, at the home route, no questions. */
  homeShows: boolean;
  /** The startup library has opened. */
  libraryShows: boolean;
  capabilitiesKnown: boolean;
}

/**
 * Where the splash lands. Home waits for the server's capability record: it
 * decides whether Home shows at all or asks its questions first.
 */
export const launchLanding = ({
  loading,
  bootstrapFailed,
  setupFlow,
  startupPending,
  homeShows,
  libraryShows,
  capabilitiesKnown,
}: LandingInput): SplashHoldInput['landing'] => {
  if (loading) {
    return bootstrapFailed ? 'other' : 'pending';
  }
  if (setupFlow) {
    return setupFlow.flow === 'fresh' ? 'fresh' : 'other';
  }
  if (startupPending) {
    return 'pending';
  }
  if (homeShows) {
    return capabilitiesKnown ? 'home' : 'pending';
  }
  return libraryShows ? 'library' : 'other';
};

/**
 * No current server after the launch (the last one was removed): reads the
 * saved servers, then opens the server page, or all of onboarding for someone
 * who never finished it. A failed read is never a fresh install.
 */
export const useNoServerFallback = (
  needsServer: boolean,
  onboardingDone: boolean,
  open: (flow: SetupFlow) => void,
) => {
  useEffect(() => {
    if (!needsServer) {
      return;
    }
    let mounted = true;
    readServerProfiles()
      .catch((): null => null)
      .then((profiles) => {
        if (!mounted) {
          return;
        }
        const flow =
          profiles === null
            ? 'pickServer'
            : decideLaunchFlow({
                profiles: profiles.length,
                onboardingDone,
                hasCurrentServer: false,
                serverSetupDone: null,
              });
        open(
          setupFlowFor(flow, profiles ?? []) ?? {
            flow: 'pickServer',
            savedProfiles: [],
          },
        );
      });
    return () => {
      mounted = false;
    };
  }, [needsServer, onboardingDone, open]);
};
