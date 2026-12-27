/**
 * The onboarding screen: holds the flow state, turns remote keys into new
 * state through the pure dispatcher, runs each effect with the app's services
 * (effects.ts) and hands the native AstraOnboarding view one page description.
 *
 * Every effect that waits (discovery, Quick Connect, Tailscale, sign-in)
 * belongs to the page that started it: leaving the page or unmounting stops
 * polling and drops late results.
 */
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Keyboard, StyleSheet, View} from 'react-native';
import {AstraOnboarding} from '@astra/home-native';
import {getLocale, systemLocale, t} from '../../i18n';
import type {Locale} from '../../i18n';
import type {JellyfinServerInfo} from '../../services/jellyfin';
import {trace} from '../../services/logging/trace';
import {defaultServerCapabilities} from '../../services/serverCapabilities';
import type {ServerCapabilities} from '../../services/serverCapabilities';
import {
  defaultPlaybackPrefs,
  defaultUserPreferences,
} from '../../services/storage';
import type {
  PlaybackPreferences,
  ServerProfile,
  UserPreferences,
} from '../../services/storage';
import {tailnetAvailable, tailnetNeedsSignIn} from '../../services/tailnet';
import {accentHex, colors} from '../../theme';
import {encodePalette} from '../PlayerScreen/overlay/paletteCodec';
import {playerPalette} from '../PlayerScreen/overlay/palette';
import {advance, detour, dispatchOnboardingKey, entryEffect} from './dispatch';
import type {OnboardingEffect, OnboardingKey} from './dispatch';
import {useOnboardingKeys} from './useOnboardingKeys';
import {encodeOnboarding} from './encode';
import {KeyboardField} from './KeyboardField';
import type {KeyboardFieldName} from './KeyboardField';
import type {OnboardingExtra} from './encode';
import {initialState, soundSeed} from './flow';
import type {OnboardingFlow, OnboardingPage, OnboardingState} from './flow';
import {
  cleartextWarning,
  connectServer,
  discoveryError,
  finishOnboarding,
  hiddenLibrariesFor,
  joinTailnet,
  loadLibraries,
  loadStores,
  pollQuickConnectApproval,
  reuseSavedProfile,
  savedEntries,
  scanServers,
  signInWithPassword,
  startQuickConnect,
  videoCardNote,
  withSaved,
} from './effects';

export interface OnboardingScreenProps {
  flow: OnboardingFlow;
  /** The signed-in profile; required by the `questions` and `serverQuestions` flows. */
  profile?: ServerProfile;
  /**
   * Saved profiles, listed first on the `pickServer` server page (automatic
   * sign-in off, or adding a server). Ignored by the other flows.
   */
  savedProfiles?: ServerProfile[];
  /**
   * The personal questions are answered (the onboarding marker). Until they
   * are, `pickServer` ends at sign-in and leaves the server's questions to
   * the `questions` flow, so nothing is asked twice.
   */
  onboardingDone: boolean;
  /** A profile was signed in (new, or a saved one reused). Onboarding carries on. */
  onConnected: (profile: ServerProfile) => void;
  /** Every answer is saved; show Home. */
  onFinished: () => void;
  /**
   * Apply (synchronously) the language; the screen re-reads its text. Only a
   * confirmed choice (`store`, on Select) is saved.
   */
  onLocale: (locale: Locale, store: boolean) => void;
  /** Back on the first page: the app's exit prompt. */
  onExit: () => void;
  /**
   * Something is drawn over the screen (the launch splash, the exit prompt):
   * keys are left to it.
   */
  paused?: boolean;
}

type Field = KeyboardFieldName;

// Where the old setup wizard showed its http:// caution: the address and
// sign-in steps.
const WARNING_PAGES: OnboardingPage[] = [
  'address',
  'signInMethod',
  'quickConnect',
  'password',
];

/** How long "You're all set" stays before Home. */
export const DONE_HOLD_MS = 1200;
const RETRY_LOAD_MS = 1500;

export const OnboardingScreen = (props: OnboardingScreenProps) => {
  const {flow, profile} = props;
  const [saved] = useState(() =>
    flow === 'pickServer' ? savedEntries(props.savedProfiles ?? []) : [],
  );
  const [state, setState] = useState<OnboardingState | null>(null);
  const [extra, setExtra] = useState<OnboardingExtra>({});
  const [direction, setDirection] = useState(0);
  const [typing, setTyping] = useState<Field | null>(null);

  // Async work reads and writes through refs so a late result never acts on
  // a stale render.
  const latest = useRef(props);
  latest.current = props;
  const stateRef = useRef<OnboardingState | null>(null);
  const extraRef = useRef<OnboardingExtra>({});
  const mounted = useRef(true);
  const pageToken = useRef(0);
  const scanId = useRef(0);
  const stopPage = useRef<(() => void) | null>(null);
  const busy = useRef(false);
  const finished = useRef(false);
  const doneTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const credentials = useRef({username: '', password: ''});
  const session = useRef<{
    info?: JellyfinServerInfo;
    profile?: ServerProfile;
    prefs: UserPreferences;
    playback: PlaybackPreferences;
    capabilities: ServerCapabilities;
    librariesFor?: string;
    /** The server whose libraries the libraries page has listed. */
    librariesLoadedFor?: string;
  }>({
    prefs: defaultUserPreferences,
    playback: defaultPlaybackPrefs,
    capabilities: defaultServerCapabilities,
  });
  // A tailnet address waiting for this TV to join the tailnet.
  const connectAfterJoin = useRef<string | null>(null);

  const patchExtra = (patch: OnboardingExtra) => {
    extraRef.current = {...extraRef.current, ...patch};
    setExtra(extraRef.current);
  };

  const update = (next: OnboardingState) => {
    stateRef.current = next;
    setState(next);
  };

  /** True while the current page is still the one that asked. */
  const pageAlive = () => {
    const token = pageToken.current;
    return () => mounted.current && pageToken.current === token;
  };

  const signedInProfile = () => session.current.profile ?? profile;

  const commit = (next: OnboardingState, effect?: OnboardingEffect) => {
    const prev = stateRef.current;
    const moved = !!prev && prev.page !== next.page;
    // Page names only, so a report can tell which step setup stopped at.
    if (!prev || moved) trace('setup.page', next.page);
    if (moved) {
      pageToken.current += 1;
      // Never carry a typed password back to the server list or another
      // account. The keyboard keeps its text while this page stays open.
      if (prev.page === 'password') {
        credentials.current.password = '';
        patchExtra({password: undefined});
      }
      if (next.page === 'server' || next.page === 'address') {
        credentials.current.username = '';
        patchExtra({username: undefined});
      }
      if (prev.page === 'libraries' && !session.current.librariesLoadedFor) {
        session.current.librariesFor = undefined;
      }
      stopPage.current?.();
      stopPage.current = null;
      busy.current = false;
      // Back pops to the last page left; anything else slides forward (a
      // finished sign-in shortens the history while moving on).
      const backward =
        next.history.length < prev.history.length &&
        prev.history[prev.history.length - 1] === next.page;
      setDirection(backward ? -1 : 1);
      patchExtra({busy: undefined, error: undefined, searching: false});
      if (!WARNING_PAGES.includes(next.page)) patchExtra({warning: undefined});
      if (next.page !== 'tailscaleSignIn') connectAfterJoin.current = null;
    }
    update(next);
    if (effect) run(effect);
    const entry = !prev || moved ? entryEffect(next) : undefined;
    if (entry && entry.kind !== effect?.kind) run(entry);
    if ((!prev || moved) && next.page === 'libraries') loadLibrariesOnce();
  };

  const moveOn = (after?: OnboardingPage) => {
    const current = stateRef.current;
    if (!current) return;
    const result = advance(current, after);
    commit(result.state, result.effect);
  };

  /** Back to the page before (the sign-in choice) with what went wrong. */
  const backWithError = (error: string) => {
    const current = stateRef.current;
    if (!current) return;
    const result = dispatchOnboardingKey(current, 'back');
    commit(result.state, result.effect);
    patchExtra({error, quickConnectCode: undefined});
  };

  const signedIn = (
    signed: ServerProfile,
    alive: () => boolean,
    after?: OnboardingPage,
  ) => {
    if (!alive()) return;
    session.current.profile = signed;
    credentials.current.password = '';
    latest.current.onConnected(signed);
    patchExtra({busy: undefined, password: undefined, warning: undefined});
    moveOn(after);
  };

  /** The chosen server's own answers, so a server added again shows them. */
  const takeServer = (serverUrl: string, capabilities: ServerCapabilities) => {
    session.current.capabilities = capabilities;
    session.current.librariesFor = undefined;
    session.current.librariesLoadedFor = undefined;
    const current = stateRef.current!;
    update({
      ...current,
      serverUrl,
      libraries: [],
      homeHiddenLibraries: [],
      serverSetupDone: capabilities.serverSetupDone,
      videoTranscode:
        capabilities.videoTranscode === 'hardware' ? 'hardware' : 'cpu',
      maxAudioChannels: soundSeed(capabilities, session.current.playback),
    });
  };

  const scan = () => {
    const alive = pageAlive();
    const id = ++scanId.current;
    const live = () => alive() && scanId.current === id;
    patchExtra({searching: true, error: undefined});
    scanServers(live, (found) => {
      const current = stateRef.current;
      if (!current) return;
      const servers = withSaved(saved, found);
      // The first server found takes the opening focus; after that, focus
      // stays on the same entry as servers arrive above the actions.
      const untouched = current.servers.length === 0 && current.focus === 0;
      const onAction = !untouched && current.focus >= current.servers.length;
      const selected = current.servers[current.focus];
      const retained = selected
        ? servers.findIndex((server) => server.id === selected.id)
        : -1;
      const focus =
        retained >= 0
          ? retained
          : onAction
          ? current.focus + servers.length - current.servers.length
          : Math.min(current.focus, servers.length);
      update({...current, servers, focus: Math.max(0, focus)});
    })
      .catch((error) => {
        if (live()) patchExtra({error: discoveryError(error)});
      })
      .finally(() => {
        if (live()) patchExtra({searching: false});
      });
  };

  const connect = (url: string) => {
    if (busy.current) return;
    // A server only reachable over Tailscale cannot answer until this TV has
    // joined: sign in here, then connect, as the old wizard did.
    if (tailnetNeedsSignIn(url)) {
      const current = stateRef.current!;
      commit({...detour(current, 'tailscaleSignIn').state, serverUrl: url});
      connectAfterJoin.current = url;
      return joinTailscale();
    }
    busy.current = true;
    const alive = pageAlive();
    patchExtra({busy: t('setup.connecting'), error: undefined});
    connectServer(url)
      .then(({info, quickConnectEnabled, capabilities}) => {
        if (!alive()) return;
        busy.current = false;
        session.current.info = info;
        patchExtra({
          busy: undefined,
          serverName: info.name,
          quickConnectEnabled,
          videoCardNote: videoCardNote(capabilities, info.name),
          warning: cleartextWarning(info.baseUrl),
        });
        takeServer(info.baseUrl, capabilities);
        moveOn();
      })
      .catch((error: Error) => {
        if (!alive()) return;
        busy.current = false;
        patchExtra({busy: undefined, error: error.message});
      });
  };

  /**
   * A saved profile, as the profile switcher has always done it: one that
   * still holds its sign-in goes straight on; a signed-out one connects and
   * signs in again, with its user name filled in.
   */
  const reuseSaved = (id: string) => {
    const chosen = latest.current.savedProfiles?.find((p) => p.id === id);
    if (!chosen || busy.current) return;
    if (!chosen.accessToken) {
      credentials.current.username = chosen.username ?? '';
      patchExtra({username: chosen.username});
      return connect(chosen.serverUrl);
    }
    busy.current = true;
    const alive = pageAlive();
    patchExtra({busy: t('setup.signingIn'), error: undefined});
    reuseSavedProfile(chosen)
      .then((reused) => {
        if (!alive() || !reused) return;
        busy.current = false;
        const {profile: signed, capabilities} = reused;
        patchExtra({
          serverName: signed.name,
          videoCardNote: videoCardNote(capabilities, signed.name),
        });
        takeServer(signed.serverUrl, capabilities);
        signedIn(signed, alive, 'password');
      })
      .catch(() => {
        if (!alive()) return;
        busy.current = false;
        patchExtra({busy: undefined, error: t('setup.signInFailed')});
      });
  };

  const signIn = () => {
    const info = session.current.info;
    if (busy.current || !info) return;
    busy.current = true;
    const alive = pageAlive();
    patchExtra({busy: t('setup.signingIn'), error: undefined});
    const {username, password} = credentials.current;
    signInWithPassword(info, username, password, alive)
      .then((signed) => {
        if (signed) signedIn(signed, alive);
      })
      .catch((error: Error) => {
        if (!alive()) return;
        busy.current = false;
        patchExtra({busy: undefined, error: error.message});
      });
  };

  const quickConnect = () => {
    const info = session.current.info;
    const alive = pageAlive();
    if (!info) return backWithError(t('setup.quickConnectStartFailed'));
    if (extraRef.current.quickConnectEnabled === false) {
      return backWithError(t('onboarding.quickConnectOff'));
    }
    patchExtra({quickConnectCode: undefined});
    startQuickConnect(info)
      .then(({code, secret}) => {
        if (!alive()) return;
        patchExtra({quickConnectCode: code});
        stopPage.current = pollQuickConnectApproval(info, secret, alive, {
          approving: () => patchExtra({busy: t('setup.signingInEllipsis')}),
          signedIn: (signed) => signedIn(signed, alive),
          failed: backWithError,
        });
      })
      .catch((error: Error) => {
        if (alive()) backWithError(error.message);
      });
  };

  const joinTailscale = () => {
    // A build without Tailscale has nothing to join: find servers as usual.
    if (!tailnetAvailable()) return moveOn();
    stopPage.current?.();
    const alive = pageAlive();
    patchExtra({busy: t('tailscale.starting'), error: undefined});
    stopPage.current = joinTailnet(alive, {
      status: (status) => {
        const waiting = status?.state === 3 && status.authUrl !== '';
        patchExtra({
          tailscaleUrl: waiting ? status.authUrl : undefined,
          busy: waiting ? t('tailscale.approve') : t('tailscale.starting'),
        });
      },
      joined: () => {
        patchExtra({busy: undefined, tailscaleUrl: undefined});
        const url = connectAfterJoin.current;
        if (!url) return moveOn();
        // Back to the page the address came from, then connect to it.
        const current = stateRef.current!;
        const result = dispatchOnboardingKey(current, 'back');
        commit(result.state, result.effect);
        connect(url);
      },
      failed: (error) => patchExtra({busy: undefined, error}),
    });
  };

  const loadLibrariesOnce = () => {
    const signed = signedInProfile();
    if (!signed || session.current.librariesFor === signed.serverUrl) return;
    session.current.librariesFor = signed.serverUrl;
    const alive = pageAlive();
    const hidden = hiddenLibrariesFor(session.current.prefs, signed.serverUrl);
    loadLibraries(signed)
      .then((libraries) => {
        const current = stateRef.current;
        if (!alive() || !current) return;
        session.current.librariesLoadedFor = signed.serverUrl;
        update({...current, libraries, homeHiddenLibraries: hidden});
      })
      .catch(() => {
        if (!alive()) return;
        // Coming back to the page tries again. Nothing loaded, so Done
        // leaves the server's hidden list as it is (librariesLoaded).
        session.current.librariesFor = undefined;
        if (mounted.current && stateRef.current?.page === 'libraries') {
          patchExtra({error: t('home.loadLibrariesFailed')});
        }
      });
  };

  const finish = () => {
    const current = stateRef.current;
    if (finished.current || !current) return;
    finished.current = true;
    const hold = current.page === 'done';
    finishOnboarding({
      state: current,
      serverUrl: signedInProfile()?.serverUrl ?? '',
      capabilities: session.current.capabilities,
      playbackBefore: session.current.playback,
      serverAnswered: current.history.includes('videoCard'),
      librariesLoaded:
        !!session.current.librariesLoadedFor &&
        session.current.librariesLoadedFor === signedInProfile()?.serverUrl,
    })
      .then(() => {
        if (!mounted.current) return;
        if (hold) {
          doneTimer.current = setTimeout(() => {
            if (mounted.current) latest.current.onFinished();
          }, DONE_HOLD_MS);
        } else {
          latest.current.onFinished();
        }
      })
      .catch(() => {
        if (!mounted.current) return;
        // A failed write must not mark setup complete. Keep all choices and
        // focus Done so Select retries, while Back still allows editing.
        finished.current = false;
        const previous = dispatchOnboardingKey(current, 'back').state;
        commit({...previous, focus: previous.libraries.length});
        patchExtra({error: t('settings.saveFailed')});
      });
  };

  function run(effect: OnboardingEffect) {
    switch (effect.kind) {
      case 'setLocale':
        latest.current.onLocale(effect.locale, effect.store);
        return;
      case 'scan':
        return scan();
      case 'connect':
        return connect(effect.url);
      case 'useSaved':
        return reuseSaved(effect.id);
      case 'startQuickConnect':
        return quickConnect();
      case 'openKeyboard':
        return setTyping(effect.field);
      case 'signIn':
        return signIn();
      case 'tailscaleJoin':
        return joinTailscale();
      case 'finish':
        return finish();
      case 'exitPrompt':
        latest.current.onExit();
        return;
      case 'preview':
        // The new state is the preview: the model re-encodes from it.
        return;
    }
  }

  const press = (key: OnboardingKey) => {
    const current = stateRef.current;
    if (!current || finished.current) return;
    const result = dispatchOnboardingKey(current, key);
    if (result.state === current && !result.effect) return;
    commit(result.state, result.effect);
  };

  // Load the stores the answers start from. A failed read is tried again
  // rather than replaced with defaults that would overwrite real answers.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = () => {
      loadStores(profile?.serverUrl)
        .then(({prefs, playback, capabilities}) => {
          if (!mounted.current) return;
          session.current.prefs = prefs;
          session.current.capabilities = capabilities;
          session.current.playback = playback;
          if (profile) {
            patchExtra({
              serverName: profile.name,
              videoCardNote: videoCardNote(capabilities, profile.name),
            });
          }
          const start = initialState(flow, {
            prefs,
            playback,
            capabilities,
            systemLocale: flow === 'fresh' ? systemLocale() : getLocale(),
            hiddenLibraries: profile
              ? hiddenLibrariesFor(prefs, profile.serverUrl)
              : [],
            onboardingDone: latest.current.onboardingDone,
          });
          commit(saved.length > 0 ? {...start, servers: saved} : start);
        })
        .catch(() => {
          if (mounted.current) timer = setTimeout(load, RETRY_LOAD_MS);
        });
    };
    load();
    return () => {
      mounted.current = false;
      pageToken.current += 1;
      stopPage.current?.();
      clearTimeout(doneTimer.current);
      if (timer) clearTimeout(timer);
    };
    // Mounted once per flow; the parent remounts for another flow.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const closeKeyboard = () => {
    setTyping(null);
    Keyboard.dismiss();
  };
  useOnboardingKeys(press, typing !== null, closeKeyboard, !!props.paused);

  const onType = (text: string) => {
    if (typing === 'address') {
      patchExtra({address: text, warning: cleartextWarning(text)});
      const current = stateRef.current;
      if (current) update({...current, serverUrl: text.trim()});
    } else if (typing === 'username') {
      credentials.current.username = text;
      patchExtra({username: text});
    } else if (typing === 'password') {
      credentials.current.password = text;
      patchExtra({password: text});
    }
  };

  const model = useMemo(() => {
    if (!state) return '';
    // The Quick Connect page always carries its progress line.
    const pageExtra =
      state.page === 'quickConnect'
        ? {...extra, busy: extra.busy ?? t('setup.waitingApproval')}
        : extra;
    return encodeOnboarding(state.page, state, pageExtra);
  }, [state, extra]);

  const accentColor = state?.accentColor;
  const palette = useMemo(
    () =>
      encodePalette({
        ...playerPalette(colors),
        screen: colors.surface.screen,
        textError: colors.text.error,
        // The chosen accent carries on past the accent page.
        ...(accentColor ? {accent: accentHex(accentColor)} : {}),
      }),
    [accentColor],
  );

  const typed =
    typing === 'address'
      ? extra.address ?? state?.serverUrl ?? ''
      : typing === 'username'
      ? extra.username ?? ''
      : extra.password ?? '';

  return (
    <View style={styles.screen} testID="onboarding-screen">
      {state ? (
        <AstraOnboarding
          style={styles.fill}
          model={model}
          palette={palette}
          page={state.page}
          focus={state.focus}
          direction={direction}
        />
      ) : null}
      {typing ? (
        <KeyboardField
          key={typing}
          field={typing}
          value={typed}
          onChangeText={onType}
          onClose={closeKeyboard}
        />
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  screen: {flex: 1, backgroundColor: colors.surface.screen},
  fill: {flex: 1},
});
