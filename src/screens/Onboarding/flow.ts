/**
 * Which onboarding pages a launch shows, and the state they share. Pure: no
 * React, no storage, no services. The key rules live in dispatch.ts; a later
 * task encodes this state for the native view and another runs the effects.
 */
import {LANGUAGES} from '../../i18n';
import type {Locale} from '../../i18n';
import type {ServerCapabilities} from '../../services/serverCapabilities';
import type {DiscoveredServer} from '../../services/jellyfin';
import type {
  PlaybackPreferences,
  UserPreferences,
} from '../../services/storage';
import type {AccentColorId} from '../../services/storage/appearance';
import type {LaunchFlow} from '../../services/onboarding';
import {audioLanguageOptions} from '../SettingsScreen/options';

export type OnboardingPage =
  | 'welcome'
  | 'language'
  | 'tailscale'
  | 'tailscaleSignIn'
  | 'server'
  | 'address'
  | 'signInMethod'
  | 'quickConnect'
  | 'password'
  | 'videoCard'
  | 'sound'
  | 'subtitles'
  | 'subtitleLook'
  | 'audioLanguage'
  | 'accent'
  | 'watching'
  | 'libraries'
  | 'done';

export type OnboardingFlow = Exclude<LaunchFlow, 'home'>;

const SERVER_PAGES: OnboardingPage[] = [
  'server',
  'address',
  'signInMethod',
  'quickConnect',
  'password',
];
const SERVER_QUESTIONS: OnboardingPage[] = [
  'videoCard',
  'sound',
  'libraries',
  'done',
];
const PERSONAL_QUESTIONS: OnboardingPage[] = [
  'videoCard',
  'sound',
  'subtitles',
  'subtitleLook',
  'audioLanguage',
  'accent',
  'watching',
  'libraries',
  'done',
];

/**
 * The pages a flow can show, in order. Pages that depend on an answer
 * (`tailscaleSignIn`, `subtitleLook`) or on a choice (`address`,
 * `quickConnect`, `password`) are listed here and skipped by the dispatcher.
 * `pickServer` lists the server-question pages too; they are only shown when
 * the chosen server is not set up yet and the personal questions are already
 * answered (before that, the `questions` flow asks them all at Home).
 */
export const pagesFor = (flow: OnboardingFlow): OnboardingPage[] => {
  switch (flow) {
    case 'fresh':
      return [
        'welcome',
        'language',
        'tailscale',
        'tailscaleSignIn',
        ...SERVER_PAGES,
        ...PERSONAL_QUESTIONS,
      ];
    case 'questions':
      return [...PERSONAL_QUESTIONS];
    case 'serverQuestions':
      return [...SERVER_QUESTIONS];
    case 'pickServer':
      return [...SERVER_PAGES, ...SERVER_QUESTIONS];
  }
};

export interface OnboardingLibrary {
  id: string;
  name: string;
  type: string;
}

export interface OnboardingState {
  flow: OnboardingFlow;
  page: OnboardingPage;
  /** Index of the focused choice (or row) on the current page. */
  focus: number;
  /** Pages already left, oldest first. Back pops it; answers are kept. */
  history: OnboardingPage[];
  /** Found servers, filled by the screen after a `scan` effect. */
  servers: DiscoveredServer[];
  /** Server libraries, filled by the screen. */
  libraries: OnboardingLibrary[];
  /** Whether the chosen server already has its video card/sound/libraries answered. */
  serverSetupDone: boolean;
  /** Whether the personal questions were answered (the onboarding marker). */
  onboardingDone: boolean;

  locale: Locale;
  useTailscale: boolean;
  /** Set by the screen once the address page has text or a server is chosen. */
  serverUrl: string;
  videoTranscode: ServerCapabilities['videoTranscode'];
  maxAudioChannels: 2 | 6;
  subtitleMode: UserPreferences['subtitleMode'];
  subtitleSize: UserPreferences['subtitleSize'];
  subtitleColor: UserPreferences['subtitleColor'];
  subtitleAppearance: UserPreferences['subtitleAppearance'];
  /** `'server'` (the account's own choice) or a language code. */
  audioLanguage: string;
  accentColor: AccentColorId;
  nextEpisodeAutoplay: boolean;
  skipIntroCredits: UserPreferences['skipIntroCredits'];
  /** Library ids left out of Home. */
  homeHiddenLibraries: string[];
}

export interface OnboardingCurrent {
  prefs: UserPreferences;
  /** The store Settings reads the audio language from. */
  playback: PlaybackPreferences;
  capabilities: ServerCapabilities;
  systemLocale: Locale;
  hiddenLibraries: string[];
  onboardingDone: boolean;
}

// Fixed value lists, in the order the pages show them.
export const TAILSCALE_CHOICES = [true, false] as const; // Yes, No
export const VIDEO_CARD_CHOICES = ['hardware', 'cpu'] as const; // Yes, No
export const SOUND_CHOICES = [2, 6] as const;
export const SUBTITLE_MODES: ReadonlyArray<UserPreferences['subtitleMode']> = [
  'default',
  'alwaysOn',
  'alwaysOff',
  'forcedOnly',
];
export const SUBTITLE_SIZES: ReadonlyArray<UserPreferences['subtitleSize']> = [
  'small',
  'medium',
  'large',
  'extraLarge',
];
export const SUBTITLE_COLORS: ReadonlyArray<UserPreferences['subtitleColor']> =
  ['white', 'gray', 'yellow', 'green', 'cyan'];
export const SUBTITLE_APPEARANCES: ReadonlyArray<
  UserPreferences['subtitleAppearance']
> = ['shadow', 'background'];
export const ACCENT_CHOICES: ReadonlyArray<AccentColorId> = [
  'astra_violet',
  'emerald',
  'amber',
  'jellyfin_blue',
];
export const SKIP_CHOICES: ReadonlyArray<UserPreferences['skipIntroCredits']> =
  ['ask', 'auto', 'ignore'];

/** Audio language values, from the same list Settings shows. */
export const audioLanguageValues = (): string[] =>
  audioLanguageOptions().map((o) => o.value);

/** The focus a page opens on: the current answer, so upgraders see theirs. */
export const focusForPage = (
  s: OnboardingState,
  page: OnboardingPage,
): number => {
  switch (page) {
    case 'tailscale':
      return s.useTailscale ? 0 : 1;
    case 'language':
      return Math.max(
        0,
        LANGUAGES.findIndex((l) => l.locale === s.locale),
      );
    case 'videoCard':
      return s.videoTranscode === 'hardware' ? 0 : 1;
    case 'sound':
      return s.maxAudioChannels === 6 ? 1 : 0;
    case 'subtitles':
      return Math.max(0, SUBTITLE_MODES.indexOf(s.subtitleMode));
    case 'audioLanguage':
      return Math.max(0, audioLanguageValues().indexOf(s.audioLanguage));
    case 'accent':
      return Math.max(0, ACCENT_CHOICES.indexOf(s.accentColor));
    default:
      return 0;
  }
};

/**
 * The sound answer a page opens on. A server still on defaults has no answer
 * of its own, so the viewer's playback setting shows (7.1 as surround).
 */
export const soundSeed = (
  capabilities: ServerCapabilities,
  playback: PlaybackPreferences,
): 2 | 6 =>
  capabilities.maxAudioChannelsSource === 'default'
    ? playback.maxAudioChannels === 2
      ? 2
      : 6
    : capabilities.maxAudioChannels;

export const initialState = (
  flow: OnboardingFlow,
  current: OnboardingCurrent,
): OnboardingState => {
  const {prefs, capabilities} = current;
  const base: OnboardingState = {
    flow,
    page: pagesFor(flow)[0],
    focus: 0,
    history: [],
    servers: [],
    libraries: [],
    serverSetupDone: capabilities.serverSetupDone,
    onboardingDone: current.onboardingDone,
    locale: current.systemLocale,
    useTailscale: false,
    serverUrl: '',
    // Only a stored 'hardware' preselects Yes; unknown/unable/cpu are No.
    videoTranscode:
      capabilities.videoTranscode === 'hardware' ? 'hardware' : 'cpu',
    maxAudioChannels: soundSeed(capabilities, current.playback),
    subtitleMode: prefs.subtitleMode,
    subtitleSize: prefs.subtitleSize,
    subtitleColor: prefs.subtitleColor,
    subtitleAppearance: prefs.subtitleAppearance,
    audioLanguage: current.playback.preferredAudioLanguage,
    accentColor: prefs.accentColor,
    nextEpisodeAutoplay: prefs.nextEpisodeAutoplay,
    skipIntroCredits: prefs.skipIntroCredits,
    homeHiddenLibraries: [...current.hiddenLibraries],
  };
  return {...base, focus: focusForPage(base, base.page)};
};
