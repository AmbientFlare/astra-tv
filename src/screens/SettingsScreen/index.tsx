import React, {useCallback, useEffect, useState} from 'react';
import {Text, View} from 'react-native';

import {useKeplerBackHandler} from '@amazon-devices/react-native-kepler';

import {AstraSettings} from '@astra/home-native';
import {encodePalette} from '../PlayerScreen/overlay/paletteCodec';
import {playerPalette} from '../PlayerScreen/overlay/palette';
import {colors} from '../../theme';
import {buildRows, sections, type Context} from './model';
import {encodeSettings} from './encode';
import {useSettingsFocus, useSettingsKeys} from './navigation';

import {
  defaultUserPreferences,
  defaultPlaybackPrefs,
  DisplayPreferences,
  getDisplayPreferences,
  getUserPreferences,
  PlaybackPreferences,
  readPlaybackPreferences,
  readServerProfiles,
  removeServerProfile,
  removeServerProfilesByUrl,
  ServerProfile,
  setDisplayPreferences,
  signOutServerProfile,
  updateUserPreferences,
  UserPreferences,
  writePlaybackPreferences,
} from '../../services/storage';
import {
  getServerCapabilities,
  serverCapabilityKey,
  updateServerCapabilities,
} from '../../services/serverCapabilities';
import type {ServerCapabilities} from '../../services/serverCapabilities';
import {getLocale, getLocaleTag, t, tn, useChangeLanguage} from '../../i18n';
import type {SettingsRoute} from './types';
import {styles} from './styles';
import {
  appliedTheme,
  applyAccent,
  getStoredTheme,
  storeTheme,
  ThemeId,
} from '../../theme';
import {getLibraries} from '../../services/jellyfin';
import type {JellyfinLibrary} from '../../services/jellyfin';
import {ConfirmDialog, DangerRow, MenuRow, Page} from './widgets';
import {
  TAILNET_DEVICE_NAME,
  isTailnetServer,
  signOutTailnet,
  tailnetAvailable,
  tailnetStatus,
  getTailnetEnabled,
} from '../../services/tailnet';
import {
  configureCrashReports,
  readCrashReportsEnabled,
} from '../../services/telemetry';

interface SettingsScreenProps {
  onSwitchUser?: (profile: ServerProfile) => void;
  onAddServer?: () => void;
  onBack?: () => void;
  initialPage?: 'tailscale' | 'syncPlay';
  onPreferencesChanged?: (preferences: UserPreferences) => void;
  /** The signed-in profile changed in place, such as a new server address. */
  onProfileUpdated?: (profile: ServerProfile) => void;
  serverProfile: ServerProfile;
  /** Stable saved server identity; profile.serverUrl may be a loopback route. */
  capabilityKey?: string;
}

const noLibraries: JellyfinLibrary[] = [];

export const SettingsScreen = ({
  onSwitchUser,
  onAddServer,
  onBack,
  initialPage,
  onPreferencesChanged,
  onProfileUpdated,
  serverProfile,
  capabilityKey: stableCapabilityKey,
}: SettingsScreenProps) => {
  const keplerBackHandler = useKeplerBackHandler();
  const changeLanguage = useChangeLanguage();
  const [stack, setStack] = useState<SettingsRoute[]>(() =>
    initialPage ? [{route: initialPage}] : [{route: 'preferences'}],
  );
  const [profiles, setProfiles] = useState<ServerProfile[]>([]);
  const [libraryLoad, setLibraryLoad] = useState<{
    profile: ServerProfile;
    libraries: JellyfinLibrary[];
    status: 'loaded' | 'error';
  } | null>(null);
  const [libraryRetry, setLibraryRetry] = useState(0);
  // The theme chosen for the next start, which may differ from the one drawn.
  const [theme, setTheme] = useState<ThemeId>(appliedTheme());
  useEffect(() => {
    let mounted = true;
    getStoredTheme().then((stored) => {
      if (mounted) {
        setTheme(stored);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);
  const [preferences, setPreferences] = useState<UserPreferences>(
    defaultUserPreferences,
  );
  const [crashReports, setCrashReports] = useState(true);
  const [playbackPrefs, setPlaybackPrefs] =
    useState<PlaybackPreferences>(defaultPlaybackPrefs);
  const [displayPreferencesState, setDisplayPreferenceState] =
    useState<DisplayPreferences>({
      imageSize: 'medium',
      imageType: 'Primary',
    });
  const [capabilities, setCapabilities] = useState<ServerCapabilities | null>(
    null,
  );
  const [confirmAction, setConfirmAction] = useState<{
    body: string;
    onConfirm: () => Promise<void>;
    title: string;
  } | null>(null);

  const focus = useSettingsFocus();
  const current = stack[stack.length - 1];
  const push = (entry: SettingsRoute) =>
    setStack((entries) => [...entries, entry]);
  const pop = useCallback(() => {
    if (stack.length > 1) {
      setStack((entries) => entries.slice(0, -1));
    } else {
      onBack?.();
    }
  }, [onBack, stack.length]);

  const refreshProfiles = useCallback(async () => {
    setProfiles(await readServerProfiles());
  }, []);

  // One entry per server; profiles are per-user, so a server with two
  // signed-in users has two profiles sharing a serverUrl.
  const serverGroups = React.useMemo(() => {
    const groups = new Map<
      string,
      {accounts: ServerProfile[]; name: string; serverUrl: string}
    >();

    for (const profile of profiles) {
      const group = groups.get(profile.serverUrl);

      if (group) {
        group.accounts.push(profile);
      } else {
        groups.set(profile.serverUrl, {
          accounts: [profile],
          name: profile.name,
          serverUrl: profile.serverUrl,
        });
      }
    }

    return [...groups.values()];
  }, [profiles]);

  useEffect(() => {
    refreshProfiles();
    getUserPreferences().then(setPreferences);
    readPlaybackPreferences().then(setPlaybackPrefs);
    getDisplayPreferences().then(setDisplayPreferenceState);
    readCrashReportsEnabled().then(setCrashReports);
  }, [refreshProfiles]);

  useEffect(() => {
    let active = true;
    setLibraryLoad(null);
    getLibraries(serverProfile.serverUrl, serverProfile.accessToken, serverProfile.userId)
      .then((items) => {
        if (active) {
          setLibraryLoad({profile: serverProfile, libraries: items, status: 'loaded'});
        }
      })
      .catch(() => {
        if (active) {
          setLibraryLoad({profile: serverProfile, libraries: [], status: 'error'});
        }
      });
    return () => {
      active = false;
    };
  }, [serverProfile, libraryRetry]);

  const currentLibraryLoad =
    libraryLoad?.profile === serverProfile
      ? libraryLoad
      : null;
  const currentLibraries = currentLibraryLoad?.libraries ?? noLibraries;
  const currentLibrariesState = currentLibraryLoad?.status ?? 'loading';

  // Kept per server: the NAS and the GPU box give different answers, and the
  // one showing here must be the one for the server currently signed in to.
  const capabilityKey =
    stableCapabilityKey || serverCapabilityKey(serverProfile.serverUrl);

  useEffect(() => {
    let active = true;
    setCapabilities(null);
    getServerCapabilities(capabilityKey).then((value) => {
      if (active) setCapabilities(value);
    });
    return () => {
      active = false;
    };
  }, [capabilityKey]);

  const handleSettingsBack = useCallback(() => {
    if (confirmAction) {
      setConfirmAction(null);
    } else if (current.route !== 'preferences' || !focus.back()) {
      pop();
    }

    return true;
  }, [confirmAction, current.route, focus, pop]);

  useEffect(() => {
    const subscription = keplerBackHandler.addEventListener(
      'hardwareBackPress',
      handleSettingsBack,
    );

    return () => {
      subscription.remove();
    };
  }, [handleSettingsBack, keplerBackHandler]);

  const savePreferences = async (patch: Partial<UserPreferences>) => {
    const next = await updateUserPreferences(patch);
    setPreferences(next);
    onPreferencesChanged?.(next);
  };

  const saveDisplayPrefs = async (next: DisplayPreferences) => {
    await setDisplayPreferences(next);
    setDisplayPreferenceState(next);
  };

  const savePlaybackPrefs = async (patch: Partial<PlaybackPreferences>) => {
    const next = await writePlaybackPreferences(patch);
    setPlaybackPrefs(next);
  };

  const inMenu = current.route === 'preferences';
  const [tailnet, setTailnet] = useState<string | null>(null);
  useEffect(() => {
    if (!inMenu || focus.section !== 3 || !tailnetAvailable()) return;
    let active = true;
    const refresh = async () => {
      const enabled = await getTailnetEnabled();
      if (!active) return;
      const status = enabled ? tailnetStatus() : null;
      setTailnet(
        !enabled
          ? t('tailscale.off')
          : status?.state === 2
          ? t('tailscale.connected', {ip: status.ip})
          : status?.state === 3
          ? t('settings.waitingApproval')
          : t('tailscale.starting'),
      );
    };
    void refresh();
    const timer = setInterval(refresh, 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [focus.section, inMenu]);
  const context: Context = {
    user: preferences,
    playback: playbackPrefs,
    display: displayPreferencesState,
    theme,
    capabilities,
    server: serverProfile,
    libraries: currentLibraries,
    serverCount: serverGroups.length,
    tailnet: tailnetAvailable() ? tailnet ?? t('common.loading') : null,
    crash: crashReports,
    saveUser: savePreferences,
    savePlayback: savePlaybackPrefs,
    saveDisplay: saveDisplayPrefs,
    saveTheme: async (value) => {
      await storeTheme(value);
      setTheme(value);
    },
    saveAccent: async (accentColor) => {
      await savePreferences({accentColor});
      applyAccent(accentColor);
    },
    saveCapability: async (videoTranscode) => {
      setCapabilities(
        await updateServerCapabilities(capabilityKey, {
          pendingCapabilityNotice: false,
          videoTranscode,
          videoTranscodeSource:
            videoTranscode === 'unknown' ? 'default' : 'stated',
        }),
      );
    },
    saveCrash: async (enabled) => {
      await configureCrashReports(enabled);
      setCrashReports(enabled);
    },
    changeLanguage: (locale) => {
      if (locale !== getLocale()) changeLanguage(locale);
    },
    push,
    panel: focus.openPanel,
  };
  const rail = sections(context);
  const rows = inMenu ? buildRows(context, focus.section, focus.panel) : [];
  const {visible, focusRow, hint} = useSettingsKeys(
    focus,
    rows,
    rail.length,
    inMenu && !confirmAction,
  );
  const palette = encodePalette({...playerPalette(colors)});

  // The specialized tools load only on entry. The menu has no offscreen
  // list or hidden focusable controls while a tool owns the remote.
  const page = (() => {
    switch (current.route) {
      case 'switchUser': {
        const {ProfileSwitcher} =
          require('../../components/ProfileSwitcher') as typeof import('../../components/ProfileSwitcher');
        return (
          <ProfileSwitcher
            currentProfileId={serverProfile.id}
            onClose={pop}
            onSelect={(profile) => {
              pop();
              onSwitchUser?.(profile);
            }}
            onAddUser={() => {
              pop();
              onAddServer?.();
            }}
          />
        );
      }
      case 'manageServers':
        return (
          <Page title={t('settings.manageServers')} onBack={pop}>
            <MenuRow
              preferred
              title={t('settings.addServer')}
              subtitle={t('settings.addServerHint')}
              onPress={onAddServer}
            />
            {serverGroups.length === 0 ? (
              <Text style={styles.infoText}>
                {t('settings.noSavedServers')}
              </Text>
            ) : null}
            {serverGroups.map((group) => (
              <MenuRow
                key={group.serverUrl}
                title={group.name}
                subtitle={`${group.serverUrl}  ·  ${
                  isTailnetServer(group.serverUrl)
                    ? `${t('settings.viaTailscale')}  ·  `
                    : ''
                }${tn('settings.userCount', group.accounts.length)}`}
                onPress={() =>
                  push({
                    route: 'serverDetail',
                    serverName: group.name,
                    serverUrl: group.serverUrl,
                  })
                }
              />
            ))}
          </Page>
        );
      case 'serverDetail': {
        const accounts =
          serverGroups.find((group) => group.serverUrl === current.serverUrl)
            ?.accounts ?? [];

        return (
          <Page title={current.serverName} onBack={pop}>
            <Text style={styles.groupTitle}>{t('settings.accounts')}</Text>
            {accounts.map((profile) => (
              <MenuRow
                key={profile.id}
                title={profile.username ?? profile.userId}
                subtitle={`${t('settings.lastUsedOn', {
                  date: new Date(profile.lastUsed).toLocaleDateString(
                    getLocaleTag(),
                  ),
                })}${
                  profile.accessToken ? '' : `  ·  ${t('profiles.signedOut')}`
                }`}
                onPress={() => push({route: 'accountDetail', profile})}
              />
            ))}
            <Text style={styles.groupTitle}>{t('settings.server')}</Text>
            <MenuRow
              title={t('settings.changeAddress')}
              subtitle={`${current.serverUrl}  ·  ${
                isTailnetServer(current.serverUrl)
                  ? t('settings.viaTailscale')
                  : t('settings.direct')
              }`}
              onPress={() =>
                push({
                  route: 'editServerAddress',
                  serverName: current.serverName,
                  serverUrl: current.serverUrl,
                })
              }
            />
            <DangerRow
              title={t('settings.removeServer')}
              subtitle={`${current.serverUrl}  ·  ${
                accounts.length === 1
                  ? t('settings.removesItsUser')
                  : t('settings.removesAllUsers')
              }`}
              onPress={() =>
                setConfirmAction({
                  title: t('settings.removeServerConfirm'),
                  body: t('settings.removeServerBody'),
                  onConfirm: async () => {
                    await removeServerProfilesByUrl(current.serverUrl);
                    await refreshProfiles();
                    setStack([
                      {route: 'preferences'},
                      {route: 'manageServers'},
                    ]);
                  },
                })
              }
            />
          </Page>
        );
      }
      case 'editServerAddress': {
        const {EditServerAddressPage} =
          require('./EditServerAddressPage') as typeof import('./EditServerAddressPage');
        return (
          <EditServerAddressPage
            accounts={
              serverGroups.find(
                (group) => group.serverUrl === current.serverUrl,
              )?.accounts ?? []
            }
            onBack={pop}
            onSaved={(newUrl, updated) => {
              setProfiles(updated);
              const active = updated.find(
                (profile) => profile.id === serverProfile.id,
              );
              if (active && active.serverUrl !== serverProfile.serverUrl) {
                onProfileUpdated?.(active);
              }
              // Back to the server, now under its new address.
              setStack((previous) => [
                ...previous.slice(0, -2),
                {
                  route: 'serverDetail',
                  serverName: current.serverName,
                  serverUrl: newUrl,
                },
              ]);
            }}
            serverName={current.serverName}
            serverUrl={current.serverUrl}
          />
        );
      }
      case 'accountDetail':
        return (
          <Page
            title={current.profile.username ?? t('settings.account')}
            onBack={pop}>
            <DangerRow
              title={t('settings.signOut')}
              subtitle={t('settings.signOutHint')}
              onPress={() =>
                setConfirmAction({
                  title: t('settings.signOutConfirm'),
                  body: t('settings.signOutBody'),
                  onConfirm: async () => {
                    await signOutServerProfile(current.profile.id);
                    await refreshProfiles();
                    pop();
                  },
                })
              }
            />
            <DangerRow
              title={t('settings.remove')}
              subtitle={t('settings.removeAccount')}
              onPress={() =>
                setConfirmAction({
                  title: t('settings.removeAccountConfirm'),
                  body: t('settings.removeAccountBody'),
                  onConfirm: async () => {
                    await removeServerProfile(current.profile.id);
                    await refreshProfiles();
                    setStack([
                      {route: 'preferences'},
                      {route: 'manageServers'},
                    ]);
                  },
                })
              }
            />
          </Page>
        );
      case 'homeRows': {
        const {HomeRowsPage} =
          require('./HomeRowsPage') as typeof import('./HomeRowsPage');
        return (
          <HomeRowsPage
            onBack={pop}
            preferences={preferences}
            profile={serverProfile}
            libraries={currentLibraries}
            librariesState={currentLibrariesState}
            retryLibraries={() => setLibraryRetry((count) => count + 1)}
            capabilityKey={capabilityKey}
            save={savePreferences}
          />
        );
      }
      case 'railLibraries': {
        const {RailLibrariesPage} =
          require('./RailLibrariesPage') as typeof import('./RailLibrariesPage');
        return (
          <RailLibrariesPage
            onBack={pop}
            preferences={preferences}
            libraries={currentLibraries}
            librariesState={currentLibrariesState}
            retryLibraries={() => setLibraryRetry((count) => count + 1)}
            save={savePreferences}
          />
        );
      }
      case 'telemetry': {
        const {TelemetryPage} =
          require('./TelemetryPage') as typeof import('./TelemetryPage');
        return <TelemetryPage onBack={pop} />;
      }
      case 'connectionTest': {
        const {ConnectionTestPage} =
          require('./ConnectionTestPage') as typeof import('./ConnectionTestPage');
        return (
          <ConnectionTestPage
            currentMaxBitrateBps={playbackPrefs.maxBitrateBps}
            onApplyBitrate={(maxBitrateBps) =>
              savePlaybackPrefs({maxBitrateBps})
            }
            onBack={pop}
            serverProfile={serverProfile}
          />
        );
      }
      case 'syncPlay': {
        const {SyncPlayPage} =
          require('./SyncPlayPage') as typeof import('./SyncPlayPage');
        return <SyncPlayPage onBack={pop} userName={serverProfile.username} />;
      }
      case 'liveConnection': {
        const {LiveConnectionPage} =
          require('./LiveConnectionPage') as typeof import('./LiveConnectionPage');
        return (
          <LiveConnectionPage onBack={pop} serverProfile={serverProfile} />
        );
      }
      case 'about': {
        const {AboutPage} =
          require('./AboutPage') as typeof import('./AboutPage');
        return <AboutPage onBack={pop} />;
      }
      case 'tailscale': {
        const {TailscalePage} =
          require('./TailscalePage') as typeof import('./TailscalePage');
        return (
          <TailscalePage
            onBack={pop}
            onSignOut={() =>
              setConfirmAction({
                title: t('tailscale.signOutConfirm'),
                body: t('tailscale.signOutBody', {name: TAILNET_DEVICE_NAME}),
                onConfirm: async () => {
                  await signOutTailnet();
                },
              })
            }
          />
        );
      }

      case 'preferences': {
        const AboutSummary =
          rail[focus.section].icon === 'info'
            ? (require('./AboutPage') as typeof import('./AboutPage'))
                .AboutSummary
            : null;
        return (
          <View
            testID="settings-screen"
            style={{flex: 1, backgroundColor: colors.surface.screen}}>
            <AstraSettings
              style={{flex: 1}}
              palette={palette}
              model={encodeSettings(
                context,
                rail,
                focus.section,
                focus.panel,
                visible,
                hint,
              )}
              section={focus.section}
              focusRow={focusRow}
            />
            {AboutSummary ? <AboutSummary /> : null}
          </View>
        );
      }
    }
  })();
  return (
    <>
      {/* Keyed by depth so a new page does not inherit the last one's scroll. */}
      <React.Fragment key={stack.length}>{page}</React.Fragment>
      {confirmAction ? (
        <ConfirmDialog
          body={confirmAction.body}
          onCancel={() => setConfirmAction(null)}
          onConfirm={() => {
            confirmAction.onConfirm().finally(() => setConfirmAction(null));
          }}
          title={confirmAction.title}
        />
      ) : null}
    </>
  );
};
