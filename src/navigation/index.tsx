import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {onTailnetRoutingChange, routeServerUrl} from '../services/tailnet';
import {ActivityIndicator, StyleSheet, Text, View} from 'react-native';
import {
  TVFocusGuideView,
  useKeplerAppStateManager,
  useKeplerBackHandler,
} from '@amazon-devices/react-native-kepler';
import {FocusableItem} from '../components/FocusableItem';
import {ProfileSwitcher} from '../components/ProfileSwitcher';
import {CURRENT_NOTICE_ID, WhatsNewNotice} from '../components/WhatsNewNotice';
import {CapabilityNotice} from '../components/CapabilityNotice';
import {SupportCard} from '../components/SupportCard';
import {trimMemory} from '../services/memoryTrim';
import {trace} from '../services/logging/trace';
import {closeLeftoverSession} from '../services/playbackSession/openSession';
import {reportPlaybackStopped} from '../services/jellyfin';
import {
  noteMemoryWarning,
  noteScreen,
} from '../services/telemetry/playbackStats';
import {readAppState, writeAppState} from '../services/storage';
import {nextAutoAdvanceCount} from '../services/episodePlayback';
import {HomeReadyParts, HomeScreen} from '../screens/HomeScreen';
import {MovieScreen} from '../screens/MovieScreen';
import {SeriesScreen} from '../screens/SeriesScreen';
import {LibraryScreen} from '../screens/LibraryScreen';
import {GenresScreen} from '../screens/GenresScreen';
import {genreLibraryEntry} from '../screens/GenresScreen/genreData';
import {
  isLibraryScope,
  sessionKey,
  type LibraryFilters,
  type LibraryInitialSort,
  type LibraryScope,
} from '../screens/LibraryScreen/libraryQuery';
import {detailPlayOrder, nextPlayerPlayOrder} from './playOrderRoutes';
import type {PlayOrder} from '../screens/LibraryScreen/playOrder';
import type {ShuffleSource} from '../screens/LibraryScreen/shuffleSource';
import {favoritesScope, SeeAllTarget} from '../screens/HomeScreen/rowStrip';
import {SetupScreen} from '../screens/SetupScreen';
import {LanguagePickerScreen} from '../screens/LanguagePickerScreen';
import {ServerCapabilitiesScreen} from '../screens/ServerCapabilitiesScreen';
import {PlayerScreen} from '../screens/PlayerScreen';
import {PersonDetailScreen} from '../screens/PersonDetailScreen';
import {SearchScreen} from '../screens/SearchScreen';
import {MusicScreen, MusicTab} from '../screens/MusicScreen';
import {LiveTvScreen} from '../screens/LiveTvScreen';
import {LiveTvChannel, liveChannelItem} from '../services/jellyfin/liveTv';
import {ArtistDetailScreen} from '../screens/ArtistDetailScreen';
import {AlbumDetailScreen} from '../screens/AlbumDetailScreen';
import {
  MusicCollectionKind,
  MusicCollectionScreen,
} from '../screens/MusicCollectionScreen';
import {detailRouteForItem, seriesTargetForItem} from './itemRoute';
import {audioPlayback} from '../services/audioPlayer';
import {serverSocket} from '../services/serverSocket';
import {syncPlay} from '../services/syncPlay';
import {NowPlayingBar} from '../components/NowPlayingBar';
import {AudioIdleVisual} from '../components/AudioIdleVisual';
import {NowPlayingScreen} from '../screens/NowPlayingScreen';
import {SettingsScreen} from '../screens/SettingsScreen';
import {
  getItemDetails,
  JellyfinLibrary,
  JellyfinMediaItem,
} from '../services/jellyfin';
import {homeRowHiddenFor} from '../services/storage/homeLibraries';
import {
  defaultUserPreferences,
  lastUsedServerProfile,
  ServerProfile,
  shouldShowSupportCard,
  upsertServerProfile,
  writePlaybackPreferences,
} from '../services/storage';
import {
  acknowledgeCapabilityNotice,
  applyServerCapabilities,
  getServerCapabilities,
  serverCapabilityKey,
} from '../services/serverCapabilities';
import {defaultServerCapabilities} from '../services/serverCapabilities/defaults';
import type {ServerCapabilities} from '../services/serverCapabilities/types';
import {getLocale, setActiveLocale, t, useChangeLanguage} from '../i18n';
import {takeLaunchReads} from '../services/startup/launchReads';
import {afterLaunch} from '../services/startup/afterLaunch';
import {ConnectionNotice} from '../components/ConnectionNotice';
import {useConnectionLoss} from '../services/network/connection';
import {accentHex, colors} from '../theme';
import {resolveStartupScreen} from '../services/storage/appearance';
import {AppShell} from './AppShell';
import {buildRailItems, hasVisibleMusic} from './railItems';
import {railIdForRoute, routeForRailItem} from './shellFocus';
import {useShellServerData} from './useShellData';
import {SplashHoldInput, useSplashHold} from './useSplashHold';

const EXIT_BACK_PRESS_COUNT = 3;
const EXIT_BACK_PRESS_WINDOW_MS = 2200;
// Back presses already in flight when the prompt opens must not close it.
const EXIT_PROMPT_SETTLE_MS = 500;

type LaunchRoute = 'loading' | 'setup';

type RouteEntry =
  | {route: 'home'}
  | {
      route: 'library';
      /** One library, or every visible one at once. */
      library: JellyfinLibrary | LibraryScope;
      initialSort?: LibraryInitialSort;
      initialFilters?: Partial<LibraryFilters>;
    }
  | {route: 'genres'}
  | {
      route: 'detail';
      item: JellyfinMediaItem;
      /** The page this item was picked on; Play carries it to the player. */
      playOrder?: PlayOrder;
    }
  | {
      route: 'series';
      seriesId: string;
      /** Opens this season; without it, the first (or the focused episode's). */
      initialSeasonId?: string;
      /** Opens focused on this episode. */
      focusEpisodeId?: string;
    }
  | {
      route: 'player';
      item: JellyfinMediaItem;
      /** Unattended episode advances that led here; see PlayerScreen. */
      consecutiveAutoAdvances?: number;
      /** When the viewer last chose to play; see PlayerScreen. */
      unattendedSinceMs?: number;
      /** Set when a SyncPlay group opened it; a new one remounts the player. */
      syncPlayNonce?: number;
      /** The list a live channel was picked from, for channel up/down. */
      liveChannels?: LiveTvChannel[];
      /** The version (media source) to open; absent plays the remembered one. */
      mediaSourceId?: string;
      /** The audio track and subtitle track (Off is -1) to open with. */
      audioStreamIndex?: number;
      subtitleStreamIndex?: number;
      /** A shuffled play order; advancing follows it and passes it on. */
      shuffleIds?: string[];
      /** A fresh order starts when this one runs out (a library shuffle). */
      shuffleRepeat?: boolean;
      /** Where more of a library shuffle's order comes from. */
      shuffleSource?: ShuffleSource;
      /** The films after this one on the page it was picked from. */
      playOrder?: PlayOrder;
    }
  | {route: 'liveTv'}
  | {route: 'music'; tab?: MusicTab}
  | {route: 'musicArtist'; artistId: string}
  | {route: 'musicAlbum'; albumId: string}
  | {route: 'nowPlaying'}
  | {
      route: 'musicCollection';
      collectionId: string;
      kind: MusicCollectionKind;
      title: string;
    }
  | {route: 'search'}
  | {route: 'settings'; page?: 'tailscale' | 'syncPlay'}
  | {route: 'addServer'}
  | {route: 'personDetail'; personId: string; personName?: string};

export const RootNavigator = () => {
  const keplerBackHandler = useKeplerBackHandler();
  const appStateManager = useKeplerAppStateManager();

  // Media control focus must be acquired before the audio player initializes,
  // or the platform refuses to start playback. Registered once here rather
  // than per screen, because playback outlives any individual screen.
  useEffect(() => {
    audioPlayback.setComponentInstance(appStateManager.getComponentInstance());
  }, [appStateManager]);

  // A SyncPlay player closed by the app going to the background comes back
  // with the app, at wherever the group has got to. Leaving the screen, or a
  // system memory warning, also sheds caches (see services/memoryTrim).
  useEffect(() => {
    const subscription = appStateManager.addAppStateListener(
      'change',
      (nextState) => {
        if (nextState === 'active') {
          syncPlay.appResumed();
        } else if (nextState === 'background') {
          trimMemory('background');
        }
      },
    );
    const memoryWarning = appStateManager.addAppStateListener(
      'memoryWarning',
      () => {
        trace('app.memoryWarning');
        noteMemoryWarning();
        trimMemory('critical');
      },
    );
    return () => {
      subscription.remove();
      memoryWarning.remove();
    };
  }, [appStateManager]);

  const [route, setRoute] = useState<LaunchRoute>('loading');
  const [askLanguage, setAskLanguage] = useState(false);
  const changeLanguage = useChangeLanguage();
  const [exitPromptVisible, setExitPromptVisible] = useState(false);
  // The saved profile, with the server's real address.
  const [savedProfile, setServerProfile] = useState<ServerProfile | null>(null);
  // What the screens use: a tailnet server's address goes through Astra's own
  // tunnel while Tailscale is on, so it is re-derived when that changes.
  const [routingVersion, setRoutingVersion] = useState(0);
  useEffect(
    () => onTailnetRoutingChange(() => setRoutingVersion((v) => v + 1)),
    [],
  );
  const serverProfile = useMemo(
    () =>
      savedProfile && {
        ...savedProfile,
        serverUrl: routeServerUrl(savedProfile.serverUrl),
      },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [savedProfile, routingVersion],
  );
  const [stack, setStack] = useState<RouteEntry[]>([{route: 'home'}]);
  const [preferences, setPreferences] = useState(defaultUserPreferences);
  const [startupLibrary, setStartupLibrary] = useState<string | null>(null);
  const [screenKey, setScreenKey] = useState(0);
  const homeBack = useRef<(() => boolean) | null>(null);
  const shellBack = useRef<(() => boolean) | null>(null);
  const [libraryMenuVisible, setLibraryMenuVisible] = useState(false);
  const [profileSwitcherVisible, setProfileSwitcherVisible] = useState(false);
  const [noticeVisible, setNoticeVisible] = useState(false);
  // What this server can do, remembered per server id. Held here because the
  // first-run questions sit between connecting and the home screen, and
  // because switching servers has to restate that server's answers -- the
  // device profile is built from one set of preferences, so without this the
  // NAS would inherit whatever the GPU box last asked for.
  const [capabilities, setCapabilities] = useState<ServerCapabilities | null>(
    null,
  );

  useEffect(() => {
    let mounted = true;
    readAppState()
      .then((state) => {
        if (mounted && state.acknowledgedNoticeId !== CURRENT_NOTICE_ID) {
          setNoticeVisible(true);
        }
      })
      .catch(() => {
        // A notice is not worth failing a launch over.
      });
    return () => {
      mounted = false;
    };
  }, []);

  // A previous run that was ended mid-film left its session open on the
  // server, which keeps that transcode until it hears the session stopped.
  // Not urgent, so it waits until the launch has drawn rather than adding a
  // read and a request to Home's.
  const leftoverServerUrl = serverProfile?.serverUrl;
  const leftoverAccessToken = serverProfile?.accessToken;
  const leftoverUserId = serverProfile?.userId;
  useEffect(() => {
    if (!leftoverServerUrl || !leftoverAccessToken || !leftoverUserId) {
      return;
    }
    afterLaunch(() => {
      closeLeftoverSession(
        {serverUrl: leftoverServerUrl, userId: leftoverUserId},
        (report) =>
          reportPlaybackStopped(leftoverServerUrl, leftoverAccessToken, report),
      )
        .then((closed) => {
          if (closed) {
            trace('report.leftover', 'closed a session left open');
          }
        })
        .catch(() => {
          // Server unreachable: the note is kept and tried at the next launch.
        });
    });
  }, [leftoverAccessToken, leftoverServerUrl, leftoverUserId]);

  const dismissNotice = useCallback(() => {
    setNoticeVisible(false);
    writeAppState({acknowledgedNoticeId: CURRENT_NOTICE_ID}).catch(() => {
      // Dismissed for this session even if the write fails.
    });
  }, []);
  const exitBackPressState = useRef({count: 0, lastPressedAt: 0});
  const current = stack[stack.length - 1] ?? {route: 'home'};
  const {libraries, librariesReady, liveTvReady, hasLiveTv} =
    useShellServerData(serverProfile, screenKey);
  const profileName = serverProfile?.username || serverProfile?.name || '';
  const locale = getLocale();
  const railItems = useMemo(
    () =>
      buildRailItems({
        profileName,
        libraries,
        order: preferences.railLibraryOrder,
        hidden: preferences.hiddenRailLibraryIds,
        hasLiveTv,
        musicVisible:
          preferences.musicEnabled &&
          hasVisibleMusic(libraries, preferences.hiddenRailLibraryIds),
      }),
    // The labels are translated when the item list is built.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [profileName, libraries, preferences, hasLiveTv, locale],
  );
  const activeRailId = railIdForRoute(current.route, {
    libraryId:
      current.route === 'library' && !isLibraryScope(current.library)
        ? current.library.id
        : undefined,
    scope:
      current.route === 'library' && isLibraryScope(current.library)
        ? current.library.genre
          ? 'genres'
          : current.initialFilters?.favorites
          ? 'favorites'
          : undefined
        : undefined,
    tab: current.route === 'music' ? current.tab : undefined,
    page: current.route === 'settings' ? current.page : undefined,
  });
  // The player shows its own connection panel, so it can pause first.
  const inPlayer = current.route === 'player';
  // Where the viewer was, for the crash tail. Route names only, no items.
  useEffect(() => {
    trace('nav', `${current.route} depth=${stack.length}`);
    noteScreen(current.route);
  }, [current.route, stack.length]);
  const connection = useConnectionLoss(!inPlayer);
  const [stillOffline, setStillOffline] = useState(false);
  const {retry: retryConnectionCheck} = connection;
  const retryConnection = useCallback(async () => {
    const online = await retryConnectionCheck();
    setStillOffline(!online);
    if (online) {
      // Remounting reloads whatever the screen failed to fetch.
      setScreenKey((key) => key + 1);
    }
  }, [retryConnectionCheck]);

  const push = useCallback(
    (entry: RouteEntry) => setStack((entries) => [...entries, entry]),
    [],
  );

  // In a SyncPlay group, Play plays for the whole group: the server sends
  // the new item to every member, and this device opens it from there.
  const playItem = useCallback(
    (
      item: JellyfinMediaItem,
      options?: {
        mediaSourceId?: string;
        fromStart?: boolean;
        audioStreamIndex?: number;
        subtitleStreamIndex?: number;
        shuffleIds?: string[];
        shuffleRepeat?: boolean;
        shuffleSource?: ShuffleSource;
        playOrder?: PlayOrder;
      },
    ) => {
      const ticks = options?.fromStart ? 0 : item.resumePositionTicks ?? 0;
      if (!syncPlay.isInGroup()) {
        push({
          route: 'player',
          item: options?.fromStart ? {...item, resumePositionTicks: 0} : item,
          mediaSourceId: options?.mediaSourceId,
          audioStreamIndex: options?.audioStreamIndex,
          subtitleStreamIndex: options?.subtitleStreamIndex,
          shuffleIds: options?.shuffleIds,
          shuffleRepeat: options?.shuffleRepeat,
          shuffleSource: options?.shuffleSource,
          playOrder: options?.playOrder,
        });
        return;
      }
      // The version applies on this TV only, through the remembered pick.
      // A shuffle order is not shared: the group plays the first pick only.
      syncPlay
        .requestPlay(item.id, ticks)
        .catch((error) =>
          console.warn('[Astra] SyncPlay could not start the item:', error),
        );
    },
    [push],
  );

  const playChannel = useCallback(
    (channel: LiveTvChannel, liveChannels: LiveTvChannel[]) => {
      push({route: 'player', item: liveChannelItem(channel), liveChannels});
    },
    [push],
  );

  const registerHomeBack = useCallback((handler: () => boolean) => {
    homeBack.current = handler;
    return () => {
      if (homeBack.current === handler) {
        homeBack.current = null;
      }
    };
  }, []);

  const registerShellBack = useCallback((handler: () => boolean) => {
    shellBack.current = handler;
    return () => {
      if (shellBack.current === handler) {
        shellBack.current = null;
      }
    };
  }, []);

  // Every place a media card can be tapped routes through here, so an item's
  // own type picks the screen. Without this an episode surfaced outside a
  // series — Continue Watching, Next Up, a search result, a view that mixes
  // types — lands on the series screen and looks like the tap did nothing.
  const openItem = useCallback(
    (item: JellyfinMediaItem, playOrder?: PlayOrder) => {
      const target = detailRouteForItem(item);

      if (target === 'musicAlbum') {
        push({route: 'musicAlbum', albumId: item.id});
        return;
      }

      if (target === 'library') {
        push({
          route: target,
          library: {id: item.id, imageUrl: item.imageUrl, name: item.name},
        });
        return;
      }

      if (target === 'series') {
        const series = seriesTargetForItem(item);
        if (series) {
          push({route: 'series', ...series});
          return;
        }
      }

      push({route: 'detail', item, playOrder});
    },
    [push],
  );

  // A Home row's See all opens the page the row was cut from.
  const seeAll = useCallback(
    (target: SeeAllTarget) => {
      switch (target.kind) {
        case 'library': {
          const library = libraries.find(({id}) => id === target.libraryId);
          if (library) {
            push({route: 'library', library, initialSort: target.sort});
          }
          break;
        }
        case 'scope':
          push({
            route: 'library',
            library: target.scope,
            initialSort: target.sort,
            initialFilters: target.filters,
          });
          break;
        case 'item':
          push({
            route: 'library',
            library: {id: target.itemId, name: target.title ?? ''},
          });
          break;
        case 'music':
          push({route: 'music', tab: target.tab});
          break;
        case 'liveTv':
          push({route: 'liveTv'});
          break;
      }
    },
    [libraries, push],
  );

  const pop = useCallback(
    () =>
      setStack((entries) => {
        if (entries.length > 1) {
          return entries.slice(0, -1);
        }
        return entries[0]?.route === 'home' ? entries : [{route: 'home'}];
      }),
    [],
  );

  // Swaps the top entry so an episode that advances to the next one does not
  // leave a finished player behind for Back to walk through.
  const replace = useCallback(
    (entry: RouteEntry) =>
      setStack((entries) => [...entries.slice(0, -1), entry]),
    [],
  );

  const resetStack = useCallback(
    (entry: RouteEntry = {route: 'home'}) => setStack([entry]),
    [],
  );

  const selectRailItem = useCallback(
    (id: string) => {
      if (!railItems.some((item) => item.id === id)) {
        return;
      }
      const destination = routeForRailItem(id);
      setLibraryMenuVisible(false);
      switch (destination.name) {
        case 'profileSwitcher':
          setProfileSwitcherVisible(true);
          break;
        case 'library': {
          const {params} = destination;
          if (!('libraryId' in params)) {
            resetStack({
              route: 'library',
              library: favoritesScope(),
              initialSort: {by: 'name', descending: false},
              initialFilters: {favorites: true},
            });
            break;
          }
          const library = libraries.find(
            (entry) => entry.id === params.libraryId,
          );
          if (library) {
            resetStack({route: 'library', library});
          }
          break;
        }
        case 'music':
          resetStack({route: 'music', tab: destination.params.tab});
          break;
        case 'settings':
          resetStack({route: 'settings', page: destination.params?.page});
          break;
        case 'none':
          // Libraries opens its fold-out inside the menu.
          break;
        default:
          resetStack({route: destination.name});
      }
    },
    [libraries, railItems, resetStack],
  );

  const exitPromptShownAt = useRef(0);
  const resetExitPresses = useCallback(() => {
    exitBackPressState.current = {count: 0, lastPressedAt: 0};
  }, []);

  const switchProfile = useCallback(
    async (profile: ServerProfile) => {
      setProfileSwitcherVisible(false);

      if (!profile.accessToken) {
        // Signed-out profile: token is gone, so route through sign-in.
        push({route: 'addServer'});
        return;
      }

      const nextProfile = {...profile, lastUsed: Date.now()};
      await upsertServerProfile(nextProfile);
      setStartupLibrary(null);
      setServerProfile(nextProfile);
      resetStack();
    },
    [push, resetStack],
  );

  const requestExitConfirmation = useCallback(() => {
    const now = Date.now();
    const lastPressedAt = exitBackPressState.current.lastPressedAt;
    const count =
      now - lastPressedAt <= EXIT_BACK_PRESS_WINDOW_MS
        ? exitBackPressState.current.count + 1
        : 1;

    exitBackPressState.current = {count, lastPressedAt: now};

    if (count >= EXIT_BACK_PRESS_COUNT) {
      exitPromptShownAt.current = now;
      setExitPromptVisible(true);
      resetExitPresses();
    }
  }, [resetExitPresses]);

  const handleBackPress = useCallback(() => {
    if (exitPromptVisible) {
      // Back on the prompt is the second "yes": it leaves. Stay is focused.
      if (Date.now() - exitPromptShownAt.current >= EXIT_PROMPT_SETTLE_MS) {
        keplerBackHandler.exitApp();
      }
      return true;
    }

    if (profileSwitcherVisible) {
      setProfileSwitcherVisible(false);
      resetExitPresses();
      return true;
    }

    if (current.route === 'player') {
      // PlayerScreen owns back while playing: it closes its overlays first
      // and shows its own exit confirm, which calls onBack/pop. Popping
      // here too would yank the user out of the movie on the first press.
      resetExitPresses();
      return true;
    }

    if (route === 'loading') {
      requestExitConfirmation();
      return true;
    }

    if (route === 'setup' && !serverProfile) {
      requestExitConfirmation();
      return true;
    }

    if (current.route === 'library' && libraryMenuVisible) {
      resetExitPresses();
      setLibraryMenuVisible(false);
      return true;
    }

    if (shellBack.current?.()) {
      resetExitPresses();
      return true;
    }

    if (current.route === 'home') {
      if (homeBack.current?.()) {
        resetExitPresses();
      } else {
        requestExitConfirmation();
      }
    } else {
      resetExitPresses();
      pop();
    }

    return true;
  }, [
    exitPromptVisible,
    keplerBackHandler,
    profileSwitcherVisible,
    requestExitConfirmation,
    resetExitPresses,
    route,
    current.route,
    libraryMenuVisible,
    pop,
    serverProfile,
  ]);

  // Keep the server's live connection pointed at whoever is signed in. It
  // follows profile switches and drops on sign-out, so pushed messages are
  // never delivered to a session that is no longer on screen.
  const socketServerUrl = serverProfile?.serverUrl;
  const socketAccessToken = serverProfile?.accessToken;
  const socketUserId = serverProfile?.userId;
  useEffect(() => {
    if (socketServerUrl && socketAccessToken) {
      serverSocket.connect(socketServerUrl, socketAccessToken);
      syncPlay.setServer({
        serverUrl: socketServerUrl,
        accessToken: socketAccessToken,
        userId: socketUserId,
      });
    } else {
      serverSocket.disconnect();
      syncPlay.setServer(null);
    }
  }, [socketServerUrl, socketAccessToken, socketUserId]);

  // A SyncPlay group picks what plays. Its item opens at the group position,
  // replacing whatever player is on screen once that one lets go of the media.
  useEffect(
    () =>
      syncPlay.onOpenRequest((request) => {
        if (!socketServerUrl || !socketAccessToken || !socketUserId) {
          return;
        }
        void (async () => {
          try {
            const item = await getItemDetails(
              socketServerUrl,
              socketAccessToken,
              socketUserId,
              request.itemId,
            );
            await syncPlay.releasePlayer();
            const entry: RouteEntry = {
              route: 'player',
              item: {...item, resumePositionTicks: request.startPositionTicks},
              syncPlayNonce: request.nonce,
            };
            setStack((entries) =>
              entries[entries.length - 1]?.route === 'player'
                ? [...entries.slice(0, -1), entry]
                : [...entries, entry],
            );
          } catch (error) {
            console.warn('[Astra] SyncPlay could not open the item:', error);
          }
        })();
      }),
    [socketServerUrl, socketAccessToken, socketUserId],
  );

  const serverId = serverProfile
    ? serverCapabilityKey(serverProfile.serverUrl)
    : '';

  useEffect(() => {
    let mounted = true;
    if (!serverId) {
      setCapabilities(null);
      return;
    }

    applyServerCapabilities(serverId, writePlaybackPreferences)
      .then((next) => {
        if (mounted) {
          setCapabilities(next);
        }
      })
      .catch(() => {
        // Falling back to the shipped defaults is the safe outcome: the
        // fallback path still discovers an unusable server on its own.
        if (mounted) {
          setCapabilities(defaultServerCapabilities);
        }
      });

    return () => {
      mounted = false;
    };
  }, [serverId]);

  const atHome = current.route === 'home';
  const interviewCompleted = capabilities?.interviewCompleted;
  useEffect(() => {
    if (!startupLibrary || !librariesReady || !interviewCompleted || !atHome) {
      return;
    }
    const visibleLibraryIds = railItems
      .filter(({id}) => id.startsWith('lib:'))
      .map(({id}) => id.slice(4));
    const target = resolveStartupScreen(startupLibrary, visibleLibraryIds);
    const library = libraries.find(({id}) => id === target);
    if (target !== 'home' && library) {
      resetStack({route: 'library', library});
    }
    setStartupLibrary(null);
  }, [
    atHome,
    interviewCompleted,
    libraries,
    librariesReady,
    railItems,
    resetStack,
    startupLibrary,
  ]);

  // Checked on every return to Home, because playback is what moves the count.
  const [supportCardVisible, setSupportCardVisible] = useState(false);
  useEffect(() => {
    if (!atHome) {
      return;
    }
    let mounted = true;
    readAppState()
      .then((state) => {
        if (mounted && shouldShowSupportCard(state)) {
          setSupportCardVisible(true);
        }
      })
      .catch(() => undefined);
    return () => {
      mounted = false;
    };
  }, [atHome]);

  const dismissSupportCard = useCallback(() => {
    setSupportCardVisible(false);
    writeAppState({supportCardShown: true}).catch(() => {
      // Dismissed for this session even if the write fails.
    });
  }, []);

  useEffect(() => {
    if (!serverId || !atHome) {
      return;
    }
    let mounted = true;
    getServerCapabilities(serverId)
      .then((next) => {
        if (mounted) {
          setCapabilities(next);
        }
      })
      .catch(() => undefined);

    return () => {
      mounted = false;
    };
  }, [atHome, serverId]);

  useEffect(() => {
    const subscription = keplerBackHandler.addEventListener(
      'hardwareBackPress',
      handleBackPress,
    );

    return () => {
      subscription.remove();
    };
  }, [handleBackPress, keplerBackHandler]);

  // A launch read that fails must not leave the spinner up for good, and it
  // must never guess "fresh install": that would show Setup to someone whose
  // servers and sign-ins are still safely stored, which reads as a sign-out.
  // The profile reads have to succeed or the viewer gets Retry; preferences
  // fall back to their defaults for this run.
  const [bootstrapFailed, setBootstrapFailed] = useState(false);
  const [bootstrapAttempt, setBootstrapAttempt] = useState(0);

  useEffect(() => {
    let mounted = true;

    const bootstrap = async () => {
      // Read together, usually already started by Boot; the last-used profile
      // comes from the same read of the saved servers.
      const reads = takeLaunchReads();
      const [profiles, storedLocale, savedPreferences] = await Promise.all([
        reads.profiles,
        reads.storedLocale,
        reads.preferences.catch(() => defaultUserPreferences),
      ]);
      const lastUsedProfile =
        savedPreferences.autoSignIn === 'mostRecent'
          ? lastUsedServerProfile(profiles)
          : null;
      if (!mounted) {
        return;
      }

      setPreferences(savedPreferences);
      setStartupLibrary(
        lastUsedProfile && savedPreferences.startupScreen !== 'home'
          ? savedPreferences.startupScreen
          : null,
      );
      setServerProfile(lastUsedProfile);
      // Existing users have saved servers and keep English until they pick a
      // language in Settings.
      setActiveLocale(storedLocale ?? 'en');
      setAskLanguage(!storedLocale && profiles.length === 0);
      setRoute('setup');
      if (profiles.length > 0) {
        resetStack();
      }
    };

    setBootstrapFailed(false);
    bootstrap().catch((error) => {
      console.warn('[Astra] Unable to read saved settings at launch:', error);
      if (mounted) {
        setBootstrapFailed(true);
      }
    });

    return () => {
      mounted = false;
    };
  }, [bootstrapAttempt, resetStack]);

  const profileSwitcher = profileSwitcherVisible ? (
    <ProfileSwitcher
      currentProfileId={serverProfile?.id}
      onAddUser={() => {
        setProfileSwitcherVisible(false);
        push({route: 'addServer'});
      }}
      onClose={() => setProfileSwitcherVisible(false)}
      onSelect={switchProfile}
    />
  ) : null;

  // Rendered in the app shell rather than inside a route: mounted inside the
  // home route, navigating away unmounted it, so a press that landed on the
  // screen behind looked like a dismissal while never acknowledging anything.
  // Held back until a profile exists so it cannot cover first-run setup, and
  // suppressed during playback.
  const developerNotice =
    noticeVisible && serverProfile && current.route !== 'player' ? (
      <WhatsNewNotice onDismiss={dismissNotice} />
    ) : null;

  // Playback is what writes the verdict, so re-read on the way back to home
  // rather than only when the server changes.
  const capabilityNotice =
    serverProfile && atHome && capabilities?.pendingCapabilityNotice ? (
      <CapabilityNotice
        onDismiss={() => {
          setCapabilities({...capabilities, pendingCapabilityNotice: false});
          acknowledgeCapabilityNotice(serverId).catch(() => undefined);
        }}
        serverName={serverProfile.name}
      />
    ) : null;

  const supportCard =
    serverProfile && atHome && supportCardVisible ? (
      <SupportCard onDismiss={dismissSupportCard} />
    ) : null;

  const connectionNotice =
    connection.lost && !inPlayer ? (
      <ConnectionNotice
        checking={connection.checking}
        onRetry={() => {
          retryConnection().catch(() => undefined);
        }}
        stillOffline={stillOffline}
      />
    ) : null;

  const exitPrompt = exitPromptVisible ? (
    <ExitPrompt
      onCancel={() => setExitPromptVisible(false)}
      onExit={() => keplerBackHandler.exitApp()}
    />
  ) : null;

  // The now-playing bar is mounted globally, below whatever screen is showing,
  // so music keeps its transport visible while browsing — including while
  // browsing video. It renders nothing when there is no queue.
  // The notice replaces the screen rather than covering it. Requesting focus
  // was not enough on device: the screen behind kept it, so the first centre
  // press went to whatever was focused there. With nothing focusable rendered
  // behind, focus has to land on the dismiss button, and navigation cannot
  // occur while the notice is up.
  const blockingNotice =
    connectionNotice ?? developerNotice ?? capabilityNotice ?? supportCard;
  const withExitPrompt = (screen: React.ReactElement, primary = false) => (
    <View style={styles.appShell}>
      <View key={screenKey} style={styles.appScreen}>
        {blockingNotice ??
          (primary && serverProfile ? (
            <>
              <AppShell
                items={railItems}
                activeId={activeRailId}
                accent={accentHex(preferences.accentColor)}
                profileName={profileName}
                onSelect={selectRailItem}
                registerBack={registerShellBack}>
                {screen}
              </AppShell>
              {profileSwitcher}
            </>
          ) : (
            screen
          ))}
      </View>
      <NowPlayingBar
        onOpen={() => {
          if (
            audioPlayback.getStatus().track &&
            current.route !== 'nowPlaying'
          ) {
            push({route: 'nowPlaying'});
          }
        }}
      />
      <AudioIdleVisual />
      {exitPrompt}
    </View>
  );

  // The launch splash stays up until the first screen can show complete.
  const landingNow: SplashHoldInput['landing'] =
    route === 'loading'
      ? bootstrapFailed
        ? 'other'
        : 'pending'
      : serverProfile &&
        current.route === 'home' &&
        !startupLibrary &&
        !(capabilities && !capabilities.interviewCompleted)
      ? 'home'
      : 'other';
  const [homeParts, setHomeParts] = useState<HomeReadyParts | null>(null);
  const [homeMountedAt, setHomeMountedAt] = useState<number | null>(null);
  useEffect(() => {
    if (landingNow === 'home' && homeMountedAt === null) {
      setHomeMountedAt(Date.now());
    }
  }, [homeMountedAt, landingNow]);
  const reportHomeReady = useCallback(
    (parts: HomeReadyParts) =>
      setHomeParts((previous) =>
        previous?.heroReady === parts.heroReady &&
        previous.rowsReady === parts.rowsReady
          ? previous
          : parts,
      ),
    [],
  );
  useSplashHold({
    landing: landingNow,
    menuReady: librariesReady,
    heroReady: homeParts?.heroReady ?? 'pending',
    rowsReady: homeParts?.rowsReady ?? false,
    homeMountedAt,
  });

  const renderHome = () =>
    withExitPrompt(
      <HomeScreen
        serverProfile={serverProfile}
        libraries={libraries}
        librariesReady={librariesReady}
        liveTvReady={liveTvReady}
        hasLiveTv={hasLiveTv}
        preferences={preferences}
        hiddenLibraryIds={preferences.hiddenRailLibraryIds}
        rowHiddenLibraryIds={
          serverProfile
            ? homeRowHiddenFor(
                preferences,
                serverCapabilityKey(serverProfile.serverUrl),
              )
            : undefined
        }
        onPlayItem={playItem}
        onOpenItem={openItem}
        onPlayChannel={playChannel}
        onSeeAll={seeAll}
        onReady={reportHomeReady}
        registerBack={registerHomeBack}
      />,
      true,
    );

  if (route === 'loading') {
    return withExitPrompt(
      <View style={styles.loading} testID="navigation-loading">
        {bootstrapFailed ? (
          <>
            <Text style={styles.loadingText} testID="navigation-load-failed">
              {t('app.loadFailed')}
            </Text>
            <FocusableItem
              hasTVPreferredFocus={true}
              onPress={() => setBootstrapAttempt((attempt) => attempt + 1)}
              style={styles.retryButton}
              testID="navigation-retry">
              <Text style={styles.retryText}>{t('common.retry')}</Text>
            </FocusableItem>
          </>
        ) : (
          <>
            <ActivityIndicator color={colors.text.accent} size="large" />
            <Text style={styles.loadingText}>{t('app.loading')}</Text>
          </>
        )}
      </View>,
    );
  }

  if (route === 'setup' && !serverProfile && askLanguage) {
    return withExitPrompt(<LanguagePickerScreen onSelect={changeLanguage} />);
  }

  if (route === 'setup' && !serverProfile) {
    return withExitPrompt(
      <SetupScreen
        onConnected={(profile) => {
          setServerProfile(profile);
          resetStack();
          setRoute('setup');
        }}
      />,
    );
  }

  // Asked once per server, and only at the home screen, so it can never
  // interrupt a stack the user has already navigated into.
  if (
    serverProfile &&
    capabilities &&
    !capabilities.interviewCompleted &&
    current.route === 'home'
  ) {
    return withExitPrompt(
      <ServerCapabilitiesScreen
        onDone={() => {
          getServerCapabilities(serverId)
            .then(setCapabilities)
            .catch(() => undefined);
        }}
        serverId={serverId}
        serverName={serverProfile.name}
      />,
    );
  }

  if (current.route === 'home') {
    if (startupLibrary) {
      return withExitPrompt(
        <View style={styles.loading} testID="navigation-startup-library">
          <ActivityIndicator color={colors.text.accent} size="large" />
          <Text style={styles.loadingText}>{t('app.loading')}</Text>
        </View>,
      );
    }
    return renderHome();
  }

  if (current.route === 'library' && serverProfile) {
    return withExitPrompt(
      <LibraryScreen
        // A different library is a different browse session: remounting is
        // what lets LibraryScreen restore its own saved scroll and focus for
        // the library being opened instead of inheriting the last one's.
        key={
          isLibraryScope(current.library)
            ? sessionKey(undefined, current.library)
            : current.library.id
        }
        {...(isLibraryScope(current.library)
          ? {scope: current.library}
          : {
              libraryId: current.library.id,
              libraryName: current.library.name,
              libraryType: current.library.type,
            })}
        initialSort={current.initialSort}
        initialFilters={current.initialFilters}
        libraries={libraries}
        hiddenLibraryIds={preferences.hiddenRailLibraryIds}
        menuVisible={libraryMenuVisible}
        onMenuVisibleChange={setLibraryMenuVisible}
        // While music is loaded the transport keys belong to it.
        onTransportKey={() => {
          if (!audioPlayback.getStatus().track) {
            return false;
          }
          audioPlayback.togglePlayPause();
          return true;
        }}
        onPlayItem={(item, options) => {
          setLibraryMenuVisible(false);
          playItem(item, options);
        }}
        onSelectItem={(item, playOrder) => {
          setLibraryMenuVisible(false);
          openItem(item, playOrder);
        }}
        serverProfile={serverProfile}
      />,
      true,
    );
  }

  if (current.route === 'genres' && serverProfile) {
    return withExitPrompt(
      <GenresScreen
        libraries={libraries}
        hiddenLibraryIds={preferences.hiddenRailLibraryIds}
        // A genre's grid sits on top, so Back comes to the same tile.
        onSelectGenre={(genre) =>
          push({route: 'library', ...genreLibraryEntry(genre)})
        }
        serverProfile={serverProfile}
      />,
      true,
    );
  }

  // Every single playable item (a movie, a video, a trailer) shares one page.
  if (current.route === 'detail' && serverProfile) {
    return withExitPrompt(
      <MovieScreen
        // A pick from More like this is a new page, not this one reused.
        key={current.item.id}
        item={current.item}
        onBack={pop}
        // The order belongs to the film the page was opened for; a trailer
        // or extra played from here has none.
        onPlay={(item, options) =>
          playItem(item, {
            ...options,
            playOrder: detailPlayOrder(
              current.item.id,
              item.id,
              current.playOrder,
            ),
          })
        }
        onSelectItem={openItem}
        onSelectPerson={(personId, personName) =>
          push({route: 'personDetail', personId, personName})
        }
        serverProfile={serverProfile}
      />,
    );
  }

  if (current.route === 'series' && serverProfile) {
    return withExitPrompt(
      <SeriesScreen
        // A pick from More like this is a new page, not this one reused.
        key={current.seriesId}
        seriesId={current.seriesId}
        initialSeasonId={current.initialSeasonId}
        focusEpisodeId={current.focusEpisodeId}
        onBack={pop}
        onPlay={playItem}
        onSelectItem={openItem}
        onSelectPerson={(personId, personName) =>
          push({route: 'personDetail', personId, personName})
        }
        serverProfile={serverProfile}
      />,
    );
  }

  if (current.route === 'liveTv' && serverProfile) {
    return withExitPrompt(
      <LiveTvScreen
        onBack={pop}
        onPlayRecording={playItem}
        onSelectChannel={playChannel}
        serverProfile={serverProfile}
      />,
      true,
    );
  }

  if (current.route === 'music' && serverProfile) {
    return withExitPrompt(
      <MusicScreen
        key={current.tab}
        initialTab={current.tab}
        onBack={pop}
        onSelect={(tab, item) => {
          if (tab === 'artists') {
            push({route: 'musicArtist', artistId: item.id});
          } else if (tab === 'albums') {
            push({route: 'musicAlbum', albumId: item.id});
          } else {
            push({
              route: 'musicCollection',
              collectionId: item.id,
              kind: tab === 'genres' ? 'genre' : 'playlist',
              title: item.title,
            });
          }
        }}
        serverProfile={serverProfile}
      />,
      true,
    );
  }

  if (current.route === 'musicArtist' && serverProfile) {
    return withExitPrompt(
      <ArtistDetailScreen
        artistId={current.artistId}
        onBack={pop}
        onSelectAlbum={(albumId) => push({route: 'musicAlbum', albumId})}
        serverProfile={serverProfile}
      />,
    );
  }

  if (current.route === 'musicAlbum' && serverProfile) {
    return withExitPrompt(
      <AlbumDetailScreen
        albumId={current.albumId}
        onBack={pop}
        onViewArtist={(artistId) => push({route: 'musicArtist', artistId})}
        serverProfile={serverProfile}
      />,
    );
  }

  if (current.route === 'musicCollection' && serverProfile) {
    return withExitPrompt(
      <MusicCollectionScreen
        collectionId={current.collectionId}
        kind={current.kind}
        onBack={pop}
        onSelectAlbum={(albumId) => push({route: 'musicAlbum', albumId})}
        serverProfile={serverProfile}
        title={current.title}
      />,
    );
  }

  if (current.route === 'nowPlaying') {
    return withExitPrompt(<NowPlayingScreen onBack={pop} />);
  }

  if (current.route === 'player' && serverProfile) {
    const autoAdvances = current.consecutiveAutoAdvances ?? 0;
    return withExitPrompt(
      <PlayerScreen
        accessToken={serverProfile.accessToken}
        consecutiveAutoAdvances={autoAdvances}
        unattendedSinceMs={current.unattendedSinceMs}
        item={current.item}
        liveChannels={current.liveChannels}
        mediaSourceId={current.mediaSourceId}
        audioStreamIndex={current.audioStreamIndex}
        subtitleStreamIndex={current.subtitleStreamIndex}
        // A new item is a new player: remounting releases the old media
        // element and starts the next one from a clean surface.
        key={`${current.item.id}:${current.syncPlayNonce ?? ''}`}
        onBack={() => {
          syncPlay.playerClosed();
          pop();
        }}
        onChangeChannel={(channel) =>
          replace({
            route: 'player',
            item: liveChannelItem(channel),
            liveChannels: current.liveChannels,
          })
        }
        shuffleIds={current.shuffleIds}
        shuffleRepeat={current.shuffleRepeat}
        shuffleSource={current.shuffleSource}
        playOrder={current.playOrder}
        onPlayNext={(
          next,
          {automatic, shuffleIds, playOrderIds, unattendedSinceMs},
        ) => {
          if (syncPlay.isInGroup()) {
            // Every member reaches the end at once; letting each one start
            // the next item would restart it for the group once per member.
            if (!automatic) {
              playItem(next);
            }
            return;
          }
          replace({
            route: 'player',
            item: next,
            shuffleIds: shuffleIds ?? current.shuffleIds,
            shuffleRepeat: current.shuffleRepeat,
            shuffleSource: current.shuffleSource,
            playOrder: nextPlayerPlayOrder(current.playOrder, playOrderIds),
            consecutiveAutoAdvances: nextAutoAdvanceCount(
              autoAdvances,
              automatic,
            ),
            unattendedSinceMs: automatic ? unattendedSinceMs : undefined,
          });
        }}
        serverUrl={serverProfile.serverUrl}
        userId={serverProfile.userId}
      />,
    );
  }

  if (current.route === 'search' && serverProfile) {
    return withExitPrompt(
      <SearchScreen
        hasLiveTv={hasLiveTv}
        libraries={libraries}
        hiddenLibraryIds={preferences.hiddenRailLibraryIds}
        onBack={pop}
        onPlay={playItem}
        onSelectChannel={playChannel}
        onSelectItem={openItem}
        onSelectPerson={(personId, personName) =>
          push({route: 'personDetail', personId, personName})
        }
        serverProfile={serverProfile}
      />,
      true,
    );
  }

  if (current.route === 'personDetail' && serverProfile) {
    return withExitPrompt(
      <PersonDetailScreen
        hiddenLibraryIds={preferences.hiddenRailLibraryIds}
        libraries={libraries}
        onPlay={playItem}
        onSelectItem={openItem}
        personId={current.personId}
        personName={current.personName}
        serverProfile={serverProfile}
      />,
    );
  }

  if (current.route === 'settings' && serverProfile) {
    return withExitPrompt(
      <SettingsScreen
        onSwitchUser={switchProfile}
        initialPage={current.page}
        onAddServer={() => push({route: 'addServer'})}
        onBack={pop}
        onPreferencesChanged={setPreferences}
        onProfileUpdated={setServerProfile}
        serverProfile={serverProfile}
      />,
    );
  }

  if (current.route === 'addServer') {
    return withExitPrompt(
      <SetupScreen
        onConnected={(profile) => {
          setServerProfile(profile);
          resetStack();
          setRoute('setup');
        }}
      />,
    );
  }

  if (!serverProfile) {
    return withExitPrompt(
      <SetupScreen
        onConnected={(profile) => {
          setServerProfile(profile);
          resetStack();
          setRoute('setup');
        }}
      />,
    );
  }

  return renderHome();
};

interface ExitPromptProps {
  onCancel: () => void;
  onExit: () => void;
}

const ExitPrompt = ({onCancel, onExit}: ExitPromptProps) => (
  <View style={styles.exitOverlay} testID="exit-confirmation">
    <View style={styles.exitDialog}>
      <Text style={styles.exitTitle}>{t('exit.title')}</Text>
      <Text style={styles.exitCopy}>{t('exit.body')}</Text>
      <TVFocusGuideView style={styles.exitActions}>
        <FocusableItem
          hasTVPreferredFocus={true}
          onPress={onCancel}
          style={styles.exitButton}
          testID="exit-cancel-button">
          <Text style={styles.exitButtonText}>{t('exit.stay')}</Text>
        </FocusableItem>
        <FocusableItem
          focus="danger"
          onPress={onExit}
          style={[styles.exitButton, styles.exitDangerButton]}
          testID="exit-confirm-button">
          <Text style={styles.exitButtonText}>{t('exit.exit')}</Text>
        </FocusableItem>
      </TVFocusGuideView>
    </View>
  </View>
);

const styles = StyleSheet.create({
  appShell: {backgroundColor: colors.surface.screen, flex: 1},
  appScreen: {flex: 1},
  loading: {
    flex: 1,
    backgroundColor: colors.surface.screen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    color: colors.text.secondary,
    fontSize: 15,
    marginTop: 12,
    maxWidth: 550,
    textAlign: 'center',
  },
  retryButton: {
    alignItems: 'center',
    backgroundColor: colors.surface.control,
    borderRadius: 4,
    justifyContent: 'center',
    marginTop: 14,
    minWidth: 90,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  retryText: {
    color: colors.text.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  exitOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    backgroundColor: colors.scrim.strong,
    justifyContent: 'center',
    padding: 32,
  },
  exitDialog: {
    width: 310,
    borderRadius: 4,
    backgroundColor: colors.surface.sunken,
    borderColor: colors.border.subtle,
    borderWidth: 1,
    padding: 18,
  },
  exitTitle: {
    color: colors.text.primary,
    fontSize: 17,
    fontWeight: '700',
  },
  exitCopy: {
    color: colors.text.secondary,
    fontSize: 11,
    lineHeight: 15,
    marginTop: 7,
  },
  exitActions: {
    flexDirection: 'row',
    gap: 9,
    marginTop: 15,
  },
  exitButton: {
    alignItems: 'center',
    backgroundColor: colors.surface.control,
    borderRadius: 3,
    minWidth: 85,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  exitDangerButton: {
    backgroundColor: colors.surface.danger,
  },
  exitButtonText: {
    color: colors.text.primary,
    fontSize: 12,
    fontWeight: '700',
  },
});
