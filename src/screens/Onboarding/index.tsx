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
import {
  useKeplerBackHandler,
  useTVEventHandler,
} from '@amazon-devices/react-native-kepler';
import {AstraOnboarding} from '@astra/home-native';
import {normalizeKeyEvent} from '../../hooks/useRemoteInput';
import {getLocale, systemLocale, t} from '../../i18n';
import type {Locale} from '../../i18n';
import {audioIdleGate} from '../../services/audioIdleGate';
import type {JellyfinServerInfo} from '../../services/jellyfin';
import {defaultServerCapabilities} from '../../services/serverCapabilities';
import type {ServerCapabilities} from '../../services/serverCapabilities';
import {defaultUserPreferences} from '../../services/storage';
import type {ServerProfile, UserPreferences} from '../../services/storage';
import {tailnetAvailable} from '../../services/tailnet';
import {accentHex, colors} from '../../theme';
import {encodePalette} from '../PlayerScreen/overlay/paletteCodec';
import {playerPalette} from '../PlayerScreen/overlay/palette';
import {advance, dispatchOnboardingKey, entryEffect} from './dispatch';
import type {OnboardingEffect, OnboardingKey} from './dispatch';
import {encodeOnboarding} from './encode';
import {KeyboardField} from './KeyboardField';
import type {KeyboardFieldName} from './KeyboardField';
import type {OnboardingExtra} from './encode';
import {initialState} from './flow';
import type {OnboardingFlow, OnboardingState} from './flow';
import {
  connectServer,
  discoveryError,
  finishOnboarding,
  hiddenLibrariesFor,
  joinTailnet,
  loadLibraries,
  loadStores,
  pollQuickConnectApproval,
  scanServers,
  signInWithPassword,
  startQuickConnect,
  videoCardNote,
} from './effects';

export interface OnboardingScreenProps {
  flow: OnboardingFlow;
  /** The signed-in profile; required by the `questions` and `serverQuestions` flows. */
  profile?: ServerProfile;
  /** A new profile was signed in and saved. Onboarding carries on. */
  onConnected: (profile: ServerProfile) => void;
  /** Every answer is saved; show Home. */
  onFinished: () => void;
  /** Apply (synchronously) and store the language; the screen re-reads its text. */
  onLocale: (locale: Locale) => void;
  /** Back on the first page: the app's exit prompt. */
  onExit: () => void;
}

type Field = KeyboardFieldName;

/** How long "You're all set" stays before Home. */
export const DONE_HOLD_MS = 1200;
const RETRY_LOAD_MS = 1500;
const KEYS: ReadonlyArray<OnboardingKey> = [
  'up',
  'down',
  'left',
  'right',
  'select',
];

export const OnboardingScreen = (props: OnboardingScreenProps) => {
  const {flow, profile} = props;
  const keplerBackHandler = useKeplerBackHandler();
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
  const typingRef = useRef<Field | null>(null);
  typingRef.current = typing;
  const mounted = useRef(true);
  const pageToken = useRef(0);
  const scanId = useRef(0);
  const stopPage = useRef<(() => void) | null>(null);
  const busy = useRef(false);
  const finished = useRef(false);
  const credentials = useRef({username: '', password: ''});
  const session = useRef<{
    info?: JellyfinServerInfo;
    profile?: ServerProfile;
    prefs: UserPreferences;
    capabilities: ServerCapabilities;
    librariesFor?: string;
  }>({prefs: defaultUserPreferences, capabilities: defaultServerCapabilities});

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
    if (moved) {
      pageToken.current += 1;
      stopPage.current?.();
      stopPage.current = null;
      busy.current = false;
      setDirection(next.history.length >= prev.history.length ? 1 : -1);
      patchExtra({busy: undefined, error: undefined, searching: false});
    }
    update(next);
    if (effect) run(effect);
    const entry = !prev || moved ? entryEffect(next) : undefined;
    if (entry && entry.kind !== effect?.kind) run(entry);
    if ((!prev || moved) && next.page === 'libraries') loadLibrariesOnce();
  };

  const moveOn = () => {
    const current = stateRef.current;
    if (!current) return;
    const result = advance(current);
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

  const signedIn = (signed: ServerProfile, alive: () => boolean) => {
    session.current.profile = signed;
    credentials.current.password = '';
    if (!mounted.current) return;
    latest.current.onConnected(signed);
    if (alive()) {
      patchExtra({busy: undefined, password: undefined});
      moveOn();
    }
  };

  const scan = () => {
    const alive = pageAlive();
    const id = ++scanId.current;
    const live = () => alive() && scanId.current === id;
    patchExtra({searching: true, error: undefined});
    scanServers(live, (servers) => {
      const current = stateRef.current;
      if (!current) return;
      // The first server found takes the opening focus; after that, focus
      // stays on the same entry as servers arrive above the actions.
      const untouched = current.servers.length === 0 && current.focus === 0;
      const onAction = !untouched && current.focus >= current.servers.length;
      const focus = onAction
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
    busy.current = true;
    const alive = pageAlive();
    patchExtra({busy: t('setup.connecting'), error: undefined});
    connectServer(url)
      .then(({info, quickConnectEnabled, capabilities}) => {
        if (!alive()) return;
        busy.current = false;
        session.current.info = info;
        session.current.capabilities = capabilities;
        patchExtra({
          busy: undefined,
          serverName: info.name,
          quickConnectEnabled,
          videoCardNote: videoCardNote(capabilities, info.name),
        });
        const current = stateRef.current!;
        // This server's own answers, so a server added again shows them.
        update({
          ...current,
          serverUrl: info.baseUrl,
          serverSetupDone: capabilities.serverSetupDone,
          videoTranscode:
            capabilities.videoTranscode === 'hardware' ? 'hardware' : 'cpu',
          maxAudioChannels: capabilities.maxAudioChannels,
        });
        moveOn();
      })
      .catch((error: Error) => {
        if (!alive()) return;
        busy.current = false;
        patchExtra({busy: undefined, error: error.message});
      });
  };

  const signIn = () => {
    const info = session.current.info;
    if (busy.current || !info) return;
    busy.current = true;
    const alive = pageAlive();
    patchExtra({busy: t('setup.signingIn'), error: undefined});
    const {username, password} = credentials.current;
    signInWithPassword(info, username, password)
      .then((signed) => signedIn(signed, alive))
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
        moveOn();
      },
      failed: (error) => patchExtra({busy: undefined, error}),
    });
  };

  const loadLibrariesOnce = () => {
    const signed = signedInProfile();
    if (!signed || session.current.librariesFor === signed.serverUrl) return;
    session.current.librariesFor = signed.serverUrl;
    const hidden = hiddenLibrariesFor(session.current.prefs, signed.serverUrl);
    loadLibraries(signed)
      .catch(() => [])
      .then((libraries) => {
        const current = stateRef.current;
        if (!mounted.current || !current) return;
        update({...current, libraries, homeHiddenLibraries: hidden});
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
      serverAnswered: current.history.includes('videoCard'),
    })
      // Never strand anyone here: a failed write is asked again next time.
      .catch(() => undefined)
      .then(() => {
        if (!mounted.current) return;
        if (hold) {
          setTimeout(() => {
            if (mounted.current) latest.current.onFinished();
          }, DONE_HOLD_MS);
        } else {
          latest.current.onFinished();
        }
      });
  };

  function run(effect: OnboardingEffect) {
    switch (effect.kind) {
      case 'setLocale':
        latest.current.onLocale(effect.locale);
        return;
      case 'scan':
        return scan();
      case 'connect':
        return connect(effect.url);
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
          if (profile) {
            patchExtra({
              serverName: profile.name,
              videoCardNote: videoCardNote(capabilities, profile.name),
            });
          }
          commit(
            initialState(flow, {
              prefs,
              playback,
              capabilities,
              systemLocale: flow === 'fresh' ? systemLocale() : getLocale(),
              hiddenLibraries: profile
                ? hiddenLibrariesFor(prefs, profile.serverUrl)
                : [],
            }),
          );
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
      if (timer) clearTimeout(timer);
    };
    // Mounted once per flow; the parent remounts for another flow.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const closeKeyboard = () => {
    setTyping(null);
    Keyboard.dismiss();
  };
  const closeRef = useRef(closeKeyboard);
  closeRef.current = closeKeyboard;

  const pressRef = useRef(press);
  pressRef.current = press;
  useEffect(() => {
    const subscription = keplerBackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        if (typingRef.current) closeRef.current();
        else pressRef.current('back');
        return true;
      },
    );
    return () => subscription.remove();
  }, [keplerBackHandler]);

  useTVEventHandler((event) => {
    if (
      typingRef.current ||
      event?.eventKeyAction === 1 ||
      event?.eventType?.endsWith('_up') ||
      audioIdleGate.consumeInput()
    )
      return;
    const key = normalizeKeyEvent(event?.eventType?.replace(/_down$/, ''));
    if (key && (KEYS as ReadonlyArray<string>).includes(key)) {
      pressRef.current(key as OnboardingKey);
    }
  });

  const onType = (text: string) => {
    if (typing === 'address') {
      patchExtra({address: text});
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
