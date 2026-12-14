/**
 * Remote keys to new onboarding state plus an effect for the screen to run.
 * Pure: nothing here touches React, storage or services.
 *
 * Focus rules (one per page kind):
 * - Choice pages (language, tailscale, server, signInMethod, videoCard, sound,
 *   subtitles, audioLanguage, accent, libraries): the page is one list. Up and
 *   Down move focus; Left and Right do the same as Up and Down, so a
 *   horizontal Yes/No or accent row works with either axis. Moving focus sets
 *   the answer live (effect `preview`, or `setLocale` on the language page;
 *   only Select stores the language, so leaving mid-page keeps the stored one).
 * - Row pages (subtitleLook, watching): each row is its own setting. Up and
 *   Down change row; Left and Right change that row's value (`preview`).
 * - Field pages (address, password): Up and Down move between the fields and
 *   the button; Left and Right do nothing. Select on a field opens the
 *   keyboard.
 * On the server page, saved profiles (`via: 'saved'`) sit first in `servers`;
 * Select on one emits `useSaved` instead of `connect`.
 * Select confirms and advances. Back pops the history stack (answers kept)
 * and, with nothing left to pop, asks to exit.
 */
import {LANGUAGES} from '../../i18n';
import type {Locale} from '../../i18n';
import {
  ACCENT_CHOICES,
  SKIP_CHOICES,
  SOUND_CHOICES,
  SUBTITLE_APPEARANCES,
  SUBTITLE_COLORS,
  SUBTITLE_MODES,
  SUBTITLE_SIZES,
  TAILSCALE_CHOICES,
  VIDEO_CARD_CHOICES,
  audioLanguageValues,
  focusForPage,
  pagesFor,
} from './flow';
import type {OnboardingPage, OnboardingState} from './flow';

export type OnboardingKey =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'select'
  | 'back';

export type OnboardingEffect =
  /** Applies the language live; `store` (Select only) also saves it. */
  | {kind: 'setLocale'; locale: Locale; store: boolean}
  | {kind: 'scan'}
  | {kind: 'connect'; url: string}
  /** A saved profile on the server page: reuse its sign-in. */
  | {kind: 'useSaved'; id: string}
  | {kind: 'startQuickConnect'}
  | {kind: 'openKeyboard'; field: 'address' | 'username' | 'password'}
  | {kind: 'signIn'}
  | {kind: 'tailscaleJoin'}
  | {kind: 'preview'}
  | {kind: 'finish'}
  | {kind: 'exitPrompt'};

export interface OnboardingResult {
  state: OnboardingState;
  effect?: OnboardingEffect;
}

const ROW_PAGES: OnboardingPage[] = ['subtitleLook', 'watching'];
// Pages of a sign-in that is over once it succeeds: Back skips them.
const SIGN_IN_PAGES: OnboardingPage[] = [
  'tailscaleSignIn',
  'address',
  'quickConnect',
  'password',
];
const SERVER_QUESTION_PAGES: OnboardingPage[] = [
  'videoCard',
  'sound',
  'libraries',
  'done',
];

/** Number of focusable entries on the current page. */
export const choiceCount = (s: OnboardingState): number => {
  switch (s.page) {
    case 'tailscaleSignIn':
      return 1;
    case 'language':
      return LANGUAGES.length;
    case 'tailscale':
    case 'videoCard':
    case 'sound':
    case 'signInMethod':
    case 'address': // field, Connect
      return 2;
    case 'server': // found servers, Type an address, Search again
      return s.servers.length + 2;
    case 'subtitles':
      return SUBTITLE_MODES.length;
    case 'subtitleLook':
      return 3;
    case 'audioLanguage':
      return audioLanguageValues().length;
    case 'accent':
      return ACCENT_CHOICES.length;
    case 'watching':
      return 2;
    case 'libraries': // each library, then Done
      return s.libraries.length + 1;
    case 'password': // username, password, Sign in
      return 3;
    case 'quickConnect':
    case 'done':
      return 0;
  }
};

/** Pages never reached by simply stepping forward. */
const skipped = (s: OnboardingState, page: OnboardingPage): boolean => {
  switch (page) {
    case 'address': // reached from the server page
    case 'quickConnect': // reached from signInMethod
    case 'password':
      return true;
    case 'tailscaleSignIn':
      return !s.useTailscale;
    case 'subtitleLook':
      return s.subtitleMode === 'alwaysOff';
    default:
      return false;
  }
};

/** What the screen runs on arriving at a page. */
export const entryEffect = (
  s: OnboardingState,
): OnboardingEffect | undefined => {
  if (s.page === 'server') return {kind: 'scan'};
  if (s.page === 'quickConnect') return {kind: 'startQuickConnect'};
  if (s.page === 'done') return {kind: 'finish'};
  return undefined;
};

const enter = (s: OnboardingState, page: OnboardingPage): OnboardingResult => {
  const moved: OnboardingState = {
    ...s,
    page,
    history: [...s.history, s.page],
    focus: 0,
  };
  const state = {...moved, focus: focusForPage(moved, page)};
  return {state, effect: entryEffect(state)};
};

/**
 * Opens a page outside the flow's own order, kept in history so Back returns.
 * The screen sends a typed tailnet address to `tailscaleSignIn` this way when
 * the TV is not on the tailnet yet, in any flow.
 */
export const detour = (s: OnboardingState, page: OnboardingPage) =>
  enter(s, page);

/**
 * Moves on from the current page: after a successful connect, sign-in or
 * Tailscale join the screen calls this. Picking a server finishes straight
 * after sign-in when the server is already set up, or when the personal
 * questions are still owed (the `questions` flow at Home asks the server's
 * with them, once). `after` steps on as if from another page: a saved sign-in
 * reused on the server page moves on from `'password'`.
 */
export const advance = (
  s: OnboardingState,
  after: OnboardingPage = s.page,
): OnboardingResult => {
  const pages = pagesFor(s.flow);
  // Quick Connect and password pages sit side by side; step past both.
  const from = after === 'quickConnect' ? 'password' : after;
  const at = pages.indexOf(from);
  const next = pages.slice(at + 1).find((p) => !skipped(s, p));
  if (!next) return {state: s, effect: {kind: 'finish'}};
  if (
    s.flow === 'pickServer' &&
    (s.serverSetupDone || !s.onboardingDone) &&
    SERVER_QUESTION_PAGES.includes(next)
  ) {
    return {state: s, effect: {kind: 'finish'}};
  }
  const result = enter(s, next);
  if (from !== 'password') return result;
  // Signed in: Back from the first question returns to the sign-in choice
  // (or the server page), never to a finished sign-in that would start again.
  const history = result.state.history.filter(
    (p) => !SIGN_IN_PAGES.includes(p),
  );
  return {...result, state: {...result.state, history}};
};

const wrap = (n: number, len: number) => (len <= 0 ? 0 : (n + len) % len);

/** Sets the answer for a choice page from the focused entry. */
const applyChoice = (s: OnboardingState, focus: number): OnboardingState => {
  switch (s.page) {
    case 'language':
      return {...s, locale: LANGUAGES[focus].locale};
    case 'tailscale':
      return {...s, useTailscale: TAILSCALE_CHOICES[focus]};
    case 'videoCard':
      return {...s, videoTranscode: VIDEO_CARD_CHOICES[focus]};
    case 'sound':
      return {...s, maxAudioChannels: SOUND_CHOICES[focus]};
    case 'subtitles':
      return {...s, subtitleMode: SUBTITLE_MODES[focus]};
    case 'audioLanguage':
      return {...s, audioLanguage: audioLanguageValues()[focus]};
    case 'accent':
      return {...s, accentColor: ACCENT_CHOICES[focus]};
    default:
      return s;
  }
};

const LIVE_PAGES: OnboardingPage[] = [
  'tailscale',
  'videoCard',
  'sound',
  'subtitles',
  'audioLanguage',
  'accent',
];

const cycle = <T>(list: ReadonlyArray<T>, value: T, step: number): T =>
  list[wrap(list.indexOf(value) + step, list.length)];

/** Left/Right on a row page changes the focused row's value. */
const changeRow = (s: OnboardingState, step: number): OnboardingState => {
  if (s.page === 'subtitleLook') {
    if (s.focus === 0) {
      return {...s, subtitleSize: cycle(SUBTITLE_SIZES, s.subtitleSize, step)};
    }
    if (s.focus === 1) {
      return {
        ...s,
        subtitleColor: cycle(SUBTITLE_COLORS, s.subtitleColor, step),
      };
    }
    return {
      ...s,
      subtitleAppearance: cycle(
        SUBTITLE_APPEARANCES,
        s.subtitleAppearance,
        step,
      ),
    };
  }
  if (s.focus === 0) return {...s, nextEpisodeAutoplay: !s.nextEpisodeAutoplay};
  return {
    ...s,
    skipIntroCredits: cycle(SKIP_CHOICES, s.skipIntroCredits, step),
  };
};

const move = (
  s: OnboardingState,
  step: number,
  axis: 'v' | 'h',
): OnboardingResult => {
  if (ROW_PAGES.includes(s.page)) {
    if (axis === 'v') {
      const focus = Math.max(0, Math.min(choiceCount(s) - 1, s.focus + step));
      return {state: {...s, focus}} as OnboardingResult;
    }
    return {
      state: changeRow(s, step),
      effect: {kind: 'preview'},
    } as OnboardingResult;
  }
  if (s.page === 'address' || s.page === 'password') {
    if (axis === 'h') return {state: s};
    const focus = Math.max(0, Math.min(choiceCount(s) - 1, s.focus + step));
    return {state: {...s, focus}};
  }
  const count = choiceCount(s);
  if (count < 2) return {state: s};
  const focus = Math.max(0, Math.min(count - 1, s.focus + step));
  if (focus === s.focus) return {state: s};
  const state = applyChoice({...s, focus}, focus);
  if (s.page === 'language') {
    return {
      state,
      effect: {kind: 'setLocale', locale: state.locale, store: false},
    };
  }
  return {
    state,
    effect: LIVE_PAGES.includes(s.page) ? {kind: 'preview'} : undefined,
  };
};

const select = (s: OnboardingState): OnboardingResult => {
  switch (s.page) {
    case 'language': {
      // Confirm the focused language and move on.
      const chosen = applyChoice(s, s.focus);
      return {
        state: advance(chosen).state,
        effect: {kind: 'setLocale', locale: chosen.locale, store: true},
      };
    }
    case 'tailscale':
    case 'videoCard':
    case 'sound':
    case 'subtitles':
    case 'audioLanguage':
    case 'accent':
      return advance(applyChoice(s, s.focus));
    case 'tailscaleSignIn':
      return {state: s, effect: {kind: 'tailscaleJoin'}};
    case 'server': {
      const found = s.servers[s.focus];
      if (found?.via === 'saved') {
        return {
          state: {...s, serverUrl: found.address},
          effect: {kind: 'useSaved', id: found.id},
        };
      }
      if (found) {
        return {
          state: {...s, serverUrl: found.address},
          effect: {kind: 'connect', url: found.address},
        };
      }
      if (s.focus === s.servers.length) return enter(s, 'address');
      return {state: s, effect: {kind: 'scan'}};
    }
    case 'address':
      if (s.focus === 0) {
        return {state: s, effect: {kind: 'openKeyboard', field: 'address'}};
      }
      return {state: s, effect: {kind: 'connect', url: s.serverUrl}};
    case 'signInMethod':
      return enter(s, s.focus === 0 ? 'quickConnect' : 'password');
    case 'password':
      if (s.focus === 0) {
        return {state: s, effect: {kind: 'openKeyboard', field: 'username'}};
      }
      if (s.focus === 1) {
        return {state: s, effect: {kind: 'openKeyboard', field: 'password'}};
      }
      return {state: s, effect: {kind: 'signIn'}};
    case 'libraries': {
      if (s.focus >= s.libraries.length) return advance(s);
      const id = s.libraries[s.focus].id;
      const hidden = s.homeHiddenLibraries.includes(id)
        ? s.homeHiddenLibraries.filter((h) => h !== id)
        : [...s.homeHiddenLibraries, id];
      return {
        state: {...s, homeHiddenLibraries: hidden},
        effect: {kind: 'preview'},
      };
    }
    case 'done':
      return {state: s, effect: {kind: 'finish'}};
    case 'quickConnect':
      return {state: s};
    default: // subtitleLook, watching
      return advance(s);
  }
};

const back = (s: OnboardingState): OnboardingResult => {
  if (s.history.length === 0) return {state: s, effect: {kind: 'exitPrompt'}};
  const history = s.history.slice(0, -1);
  const page = s.history[s.history.length - 1];
  const moved = {...s, page, history};
  const state = {...moved, focus: focusForPage(moved, page)};
  // Returning to the server page scans again; leaving quick connect needs
  // no effect here (the screen cancels its own poll on page change).
  return {state, effect: page === 'server' ? {kind: 'scan'} : undefined};
};

export const dispatchOnboardingKey = (
  s: OnboardingState,
  key: OnboardingKey,
): OnboardingResult => {
  switch (key) {
    case 'up':
      return move(s, -1, 'v');
    case 'down':
      return move(s, 1, 'v');
    case 'left':
      return move(s, -1, 'h');
    case 'right':
      return move(s, 1, 'h');
    case 'select':
      return select(s);
    case 'back':
      return back(s);
  }
};
