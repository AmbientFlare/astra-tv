import AsyncStorage from '@amazon-devices/react-native-async-storage__async-storage';

/** Holds `'done'` once the personal questions have been answered. */
export const ONBOARDING_KEY = 'astra.onboarding.v2';

/**
 * Rejects when storage fails. A failed read must never look like a fresh
 * install, so the caller's bootstrap shows Retry instead of guessing.
 */
export const readOnboardingDone = async (): Promise<boolean> =>
  (await AsyncStorage.getItem(ONBOARDING_KEY)) === 'done';

export const markOnboardingDone = async (): Promise<void> => {
  await AsyncStorage.setItem(ONBOARDING_KEY, 'done');
};

export type LaunchFlow =
  | 'fresh'
  | 'pickServer'
  | 'questions'
  | 'serverQuestions'
  | 'home';

export interface LaunchFlowInput {
  profiles: number;
  onboardingDone: boolean;
  hasCurrentServer: boolean;
  /** null until the server's capabilities have been read. */
  serverSetupDone: boolean | null;
}

/**
 * Who sees what at launch. Order matters: a missing server outranks the
 * personal questions, and an unread capability record goes home for now and
 * is decided again once it has been read.
 */
export const decideLaunchFlow = (i: LaunchFlowInput): LaunchFlow => {
  if (i.profiles === 0 && !i.onboardingDone) return 'fresh';
  if (!i.hasCurrentServer) return 'pickServer';
  if (!i.onboardingDone) return 'questions';
  if (i.serverSetupDone === false) return 'serverQuestions';
  return 'home';
};
