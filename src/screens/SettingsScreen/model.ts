import {themeSwatch} from '../../theme/themes';
import {APP_VERSION, BUILD_NUMBER} from '../../config/app';
import {getLocale, LANGUAGES, t, tn} from '../../i18n';
import type {JellyfinLibrary} from '../../services/jellyfin';
import type {
  ServerCapabilities,
  VideoTranscodeCapability,
} from '../../services/serverCapabilities';
import {
  SHUFFLE_STILL_WATCHING_OPTIONS,
  STILL_WATCHING_OPTIONS,
  type DisplayPreferences,
  type PlaybackPreferences,
  type UserPreferences,
  type ServerProfile,
} from '../../services/storage';
import {accentHex, appliedTheme, type ThemeId} from '../../theme';
import * as choices from './options';
import type {SettingsRoute} from './types';

type UserFields = Omit<
  UserPreferences,
  'preferredAudioLanguage' | 'maxStreamingBitrate' | 'seekDurationSeconds'
>;
type Save = void | Promise<void>;
type Option<T> = {value: T; label: string};
type Metadata = {
  group?: string;
  hint?: string;
  tag?: string;
  disabled?: boolean;
  swatch?: string;
};
export type Row = Metadata & {
  title: string;
  value: string;
  kind: 'step' | 'toggleOn' | 'toggleOff' | 'action' | 'choice' | 'selected';
  activate: () => Save;
  step?: (direction: 1 | -1) => Save;
  list?: {labels: string[]; selected: number; choose: (index: number) => Save};
};
export type Panel = 'main' | 'subtitleAppearance' | 'homeSections' | 'artwork';
export interface Context {
  user: UserFields;
  playback: PlaybackPreferences;
  display: DisplayPreferences;
  theme: ThemeId;
  capabilities: ServerCapabilities | null;
  server: ServerProfile;
  libraries: JellyfinLibrary[];
  serverCount: number;
  tailnet: string | null;
  crash: boolean;
  saveUser: (patch: Partial<UserFields>) => Save;
  savePlayback: (patch: Partial<PlaybackPreferences>) => Save;
  saveDisplay: (value: DisplayPreferences) => Save;
  saveTheme: (value: ThemeId) => Save;
  saveAccent: (value: UserFields['accentColor']) => Save;
  saveCapability: (value: VideoTranscodeCapability) => Save;
  saveCrash: (value: boolean) => Save;
  changeLanguage: (value: ReturnType<typeof getLocale>) => Save;
  push: (route: SettingsRoute) => void;
  panel: (panel: Panel) => void;
}
const onOff = (on: boolean) => t(on ? 'settings.on' : 'settings.off');
const label = <T>(options: readonly Option<T>[], value: T) =>
  options.find((o) => o.value === value)?.label ?? options[0].label;
const toggle = (
  title: string,
  on: boolean,
  save: (on: boolean) => Save,
  meta: Metadata = {},
): Row => ({
  title,
  value: onOff(on),
  kind: on ? 'toggleOn' : 'toggleOff',
  activate: () => save(!on),
  hint: t('settings.toggleHint'),
  ...meta,
});
const action = (
  title: string,
  activate: () => void,
  value = t('settings.open'),
  meta: Metadata = {},
): Row => ({
  title,
  value,
  activate,
  kind: 'action',
  hint: t('settings.selectHint'),
  ...meta,
});
// Choice count determines the interaction. A new option can turn a stepper
// into an in-pane picker without changing the route or the storage binding.
export function choice<T>(
  title: string,
  options: readonly Option<T>[],
  value: T,
  save: (value: T) => Save,
  meta: Metadata = {},
): Row {
  const selected = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const choose = (index: number) => save(options[index].value);
  const step = (direction: 1 | -1) =>
    choose((selected + direction + options.length) % options.length);
  const inline = options.length <= 5;
  return {
    title,
    value: options[selected].label,
    kind: inline ? 'step' : 'action',
    activate: () => step(1),
    ...(inline
      ? {step}
      : {list: {selected, labels: options.map((o) => o.label), choose}}),
    hint: t(inline ? 'settings.changeHint' : 'settings.selectHint'),
    ...meta,
  };
}
const seconds = <T extends number>(values: readonly T[]) =>
  values.map((value) => ({value, label: tn('settings.secondsCount', value)}));
const bitrateLabel = (p: PlaybackPreferences) =>
  choices.bitrateOptions().find((o) => o.value === p.maxBitrateBps)?.label ??
  p.maxBitrateBps / 1000000 + ' Mbps';
const languageName = () =>
  LANGUAGES.find((l) => l.locale === getLocale())?.name ?? getLocale();
const version = () =>
  APP_VERSION + ' · ' + t('about.build', {build: BUILD_NUMBER});

export const sections = ({user: u, playback: p, theme, server}: Context) =>
  [
    {
      icon: 'play',
      title: t('settings.playback'),
      summary: [
        t('settings.autoplaySummary', {value: onOff(u.nextEpisodeAutoplay)}),
        t('settings.skipSummary', {
          mode: choices.labelForSkip(u.skipIntroCredits),
        }),
        bitrateLabel(p),
      ].join(' · '),
    },
    {
      icon: 'audio',
      title: t('settings.audioSubtitles'),
      summary: [
        t('settings.audioSummary', {
          language: label(
            choices.audioLanguageOptions(),
            p.preferredAudioLanguage,
          ),
        }),
        t('settings.subtitleSummary', {
          mode: choices.labelForSubtitleMode(u.subtitleMode),
        }),
      ].join(' · '),
    },
    {
      icon: 'home',
      title: t('settings.homeAppearance'),
      summary: label(choices.themeOptions(), theme) + ' · ' + languageName(),
    },
    {
      icon: 'servers',
      title: t('settings.serversAccounts'),
      summary: server.name + ' · ' + (server.username ?? server.userId),
    },
    {
      icon: 'settings',
      title: t('settings.advanced'),
      summary: t('settings.statsForNerds') + ' · ' + onOff(p.showPlaybackStats),
    },
    {icon: 'info', title: t('settings.privacyAbout'), summary: version()},
  ] as const;

function watching({
  user: u,
  playback: p,
  saveUser,
  savePlayback,
  push,
}: Context): Row[] {
  const disabled = !u.nextEpisodeAutoplay;
  return [
    toggle(
      t('settings.nextEpisodeAutoplay'),
      u.nextEpisodeAutoplay,
      (nextEpisodeAutoplay) => saveUser({nextEpisodeAutoplay}),
      {
        group: t('settings.watching'),
        hint: t('settings.countdownValue', {
          seconds: u.nextEpisodeCountdownSeconds,
        }),
      },
    ),
    choice(
      t('settings.countdownDuration'),
      seconds([10, 15, 30] as const),
      u.nextEpisodeCountdownSeconds,
      (nextEpisodeCountdownSeconds) => saveUser({nextEpisodeCountdownSeconds}),
      {disabled},
    ),
    choice(
      t('settings.stillWatching'),
      STILL_WATCHING_OPTIONS.map((value) => ({
        value,
        label: choices.labelForStillWatching(value),
      })),
      u.stillWatchingAfterEpisodes,
      (stillWatchingAfterEpisodes) => saveUser({stillWatchingAfterEpisodes}),
      {disabled},
    ),
    choice(
      t('settings.skipIntro'),
      (['ask', 'auto', 'ignore'] as const).map((value) => ({
        value,
        label: choices.labelForSkip(value),
      })),
      u.skipIntroCredits,
      (skipIntroCredits) => saveUser({skipIntroCredits}),
    ),
    choice(
      t('settings.seekDuration'),
      seconds([10, 15, 30, 60]),
      p.seekDurationSeconds,
      (seekDurationSeconds) => savePlayback({seekDurationSeconds}),
    ),
    choice(
      t('settings.shuffleStillWatching'),
      SHUFFLE_STILL_WATCHING_OPTIONS.map((value) => ({
        value,
        label: choices.labelForShuffleStillWatching(value),
      })),
      u.shuffleStillWatchingAfterMinutes,
      (shuffleStillWatchingAfterMinutes) =>
        saveUser({shuffleStillWatchingAfterMinutes}),
    ),
    {
      ...choice(
        t('settings.maxBitrate'),
        choices.bitrateOptions(),
        p.maxBitrateBps,
        (maxBitrateBps) => savePlayback({maxBitrateBps}),
        {group: t('settings.quality')},
      ),
      value: bitrateLabel(p),
    },
    action(
      t('settings.testConnection'),
      () => push({route: 'connectionTest'}),
      undefined,
      {hint: t('settings.testConnectionHint')},
    ),
  ];
}
function audio({
  user: u,
  playback: p,
  saveUser,
  savePlayback,
  panel,
}: Context): Row[] {
  return [
    choice(
      t('settings.audioLanguage'),
      choices.audioLanguageOptions(),
      p.preferredAudioLanguage,
      (preferredAudioLanguage) => savePlayback({preferredAudioLanguage}),
      {group: t('media.audio'), hint: t('settings.audioLanguageHint')},
    ),
    choice(
      t('settings.fallbackLanguage'),
      choices.fallbackLanguageOptions(),
      p.fallbackLanguage,
      (fallbackLanguage) => savePlayback({fallbackLanguage}),
      {hint: t('settings.fallbackLanguageHint')},
    ),
    choice(
      t('settings.audioOutput'),
      choices.audioChannelOptions(),
      p.maxAudioChannels,
      (maxAudioChannels) => savePlayback({maxAudioChannels}),
      {hint: t('settings.audioOutputHint')},
    ),
    choice(
      t('settings.subtitleMode'),
      choices.subtitleModeOptions(),
      u.subtitleMode,
      (subtitleMode) => saveUser({subtitleMode}),
      {group: t('player.subtitles'), hint: t('settings.subtitleModeHint')},
    ),
    choice(
      t('settings.subtitleLanguage'),
      choices.languageOptions(),
      u.preferredSubtitleLanguage,
      (preferredSubtitleLanguage) => saveUser({preferredSubtitleLanguage}),
    ),
    action(
      t('settings.subtitleAppearance'),
      () => panel('subtitleAppearance'),
      choices.labelForSubtitleLook(u),
      {hint: t('settings.subtitleAppearanceHint')},
    ),
  ];
}
export function subtitleLook({user: u, saveUser}: Context): Row[] {
  return [
    choice(
      t('settings.subtitleSize'),
      choices.subtitleSizeOptions(),
      u.subtitleSize,
      (subtitleSize) => saveUser({subtitleSize}),
      {group: t('settings.subtitleAppearance')},
    ),
    choice(
      t('settings.subtitleColor'),
      choices.subtitleColorOptions(),
      u.subtitleColor,
      (subtitleColor) => saveUser({subtitleColor}),
    ),
    choice(
      t('settings.subtitleStyle'),
      choices.subtitleAppearanceOptions(),
      u.subtitleAppearance,
      (subtitleAppearance) => saveUser({subtitleAppearance}),
      {hint: t('settings.subtitleAppearanceNote')},
    ),
  ];
}
export function artwork({display: d, saveDisplay}: Context): Row[] {
  return [
    choice(
      t('settings.imageSize'),
      [
        {value: 'small', label: t('settings.small')},
        {value: 'medium', label: t('settings.medium')},
        {value: 'large', label: t('settings.large')},
      ] as const,
      d.imageSize,
      (imageSize) => saveDisplay({...d, imageSize}),
      {group: t('settings.libraryArtwork')},
    ),
    choice(
      t('settings.imageType'),
      [
        {value: 'Primary', label: t('settings.poster')},
        {value: 'Thumb', label: t('settings.thumb')},
        {value: 'Banner', label: t('settings.banner')},
      ] as const,
      d.imageType,
      (imageType) => saveDisplay({...d, imageType}),
    ),
  ];
}
export function homeSections({user: u, saveUser}: Context): Row[] {
  return (
    [
      'continueWatching',
      'onNow',
      'nextUp',
      'latestMovies',
      'latestShows',
    ] as const
  ).map((key, i) =>
    toggle(
      t(`home.${key}`),
      u.homeSections[key],
      (on) => saveUser({homeSections: {...u.homeSections, [key]: on}}),
      {group: i === 0 ? t('settings.homeSections') : undefined},
    ),
  );
}
export function themeRow({theme, saveTheme}: Context): Row {
  return choice(t('settings.theme'), choices.themeOptions(), theme, saveTheme, {
    group: t('settings.appearance'),
    hint: t('settings.themeRestartNote'),
    tag: theme !== appliedTheme() ? t('settings.afterRestart') : undefined,
    swatch: themeSwatch(theme),
  });
}
function appearance(c: Context): Row[] {
  const {libraries, user: u, panel, push, saveUser} = c;
  const startup = [
    {value: 'home', label: t('settings.homeChoice')},
    ...libraries
      .filter(
        (l) =>
          !u.hiddenRailLibraryIds.includes(l.id) &&
          !['livetv', 'music', 'playlists'].includes(
            l.type?.toLowerCase() ?? '',
          ),
      )
      .map((l) => ({value: l.id, label: l.name})),
  ];
  return [
    themeRow(c),
    action(
      t('settings.homeRows'),
      () => push({route: 'homeRows'}),
      t('settings.open'),
      {hint: t('settings.homeRowsHint')},
    ),
    action(
      t('settings.railLibraries'),
      () => push({route: 'railLibraries'}),
      t('settings.open'),
      {hint: t('settings.railLibrariesHint')},
    ),
    action(
      t('settings.homeSections'),
      () => panel('homeSections'),
      Object.values(u.homeSections).filter(Boolean).length + '/5',
      {hint: t('settings.homeSectionsHint')},
    ),
    action(
      t('settings.libraryArtwork'),
      () => panel('artwork'),
      artwork(c)
        .map((r) => r.value)
        .join(' · '),
      {hint: t('settings.displayPreferencesHint')},
    ),
    choice(
      t('settings.startupScreen'),
      startup,
      u.startupScreen,
      (startupScreen) => saveUser({startupScreen}),
    ),
    choice(
      t('settings.spoilerProtection'),
      [
        {value: 'off', label: t('settings.spoilersOff')},
        {value: 'blur_thumbs', label: t('settings.blurThumbnails')},
        {
          value: 'blur_thumbs_and_hide_synopsis',
          label: t('settings.hideSynopsis'),
        },
      ] as const,
      u.spoilerProtection,
      (spoilerProtection) => saveUser({spoilerProtection}),
    ),
    toggle(
      t('settings.technicalBadges'),
      u.showTechnicalBadges,
      (showTechnicalBadges) => saveUser({showTechnicalBadges}),
    ),
    choice(
      t('settings.accentColor'),
      [
        {value: 'astra_violet', label: t('settings.accentViolet')},
        {value: 'emerald', label: t('settings.accentEmerald')},
        {value: 'amber', label: t('settings.accentAmber')},
        {value: 'jellyfin_blue', label: t('settings.accentBlue')},
      ] as const,
      u.accentColor,
      c.saveAccent,
      {swatch: accentHex(u.accentColor)},
    ),
    toggle(
      t('settings.backdropBlur'),
      u.focusedBackdropEnabled,
      (focusedBackdropEnabled) => saveUser({focusedBackdropEnabled}),
      {hint: t('settings.backdropBlurHint')},
    ),
    toggle(
      t('settings.musicPlaylists'),
      u.musicEnabled,
      (musicEnabled) => saveUser({musicEnabled}),
      {hint: t('settings.musicHint')},
    ),
    choice(
      t('settings.language'),
      LANGUAGES.map((l) => ({label: l.name, value: l.locale})),
      getLocale(),
      c.changeLanguage,
    ),
  ];
}
function servers({
  user: u,
  server,
  saveUser,
  push,
  serverCount,
  tailnet,
}: Context): Row[] {
  return [
    action(
      t('settings.switchUser'),
      () => push({route: 'switchUser'}),
      server.username ?? server.userId,
      {group: t('settings.accounts')},
    ),
    action(
      t('settings.manageServers'),
      () => push({route: 'manageServers'}),
      tn('settings.savedServers', serverCount),
      {hint: t('settings.loginHint')},
    ),
    choice(
      t('settings.autoSignIn'),
      [
        {label: t('settings.disable'), value: 'disabled'},
        {label: t('settings.mostRecentlyUsed'), value: 'mostRecent'},
      ] as const,
      u.autoSignIn,
      (autoSignIn) => saveUser({autoSignIn}),
    ),
    choice(
      t('settings.sortAccountsBy'),
      [
        {label: t('settings.mostRecentlyUsed'), value: 'lastUsed'},
        {label: t('settings.name'), value: 'name'},
      ] as const,
      u.accountSortBy,
      (accountSortBy) => saveUser({accountSortBy}),
    ),
    ...(tailnet === null
      ? []
      : [
          action(
            t('settings.tailscale'),
            () => push({route: 'tailscale'}),
            tailnet,
            {hint: t('tailscale.hint')},
          ),
        ]),
    action(
      t('settings.watchTogether'),
      () => push({route: 'syncPlay'}),
      'SyncPlay',
      {hint: t('settings.syncPlayHint')},
    ),
  ];
}
function advanced({
  capabilities,
  playback: p,
  savePlayback,
  saveCapability,
  push,
}: Context): Row[] {
  return [
    choice(
      t('settings.serverTranscoding'),
      choices.videoTranscodeOptions(),
      capabilities?.videoTranscode === 'unable'
        ? 'unknown'
        : capabilities?.videoTranscode ?? 'unknown',
      saveCapability,
      {
        group: t('settings.compatibility'),
        tag: t('settings.perServer'),
        hint: capabilities
          ? choices.capabilitySourceNote(capabilities)
          : t('settings.loadingServerSettings'),
      },
    ),
    choice(
      t('settings.hlsSegmentLength'),
      choices.hlsSegmentLengthOptions(),
      p.hlsSegmentLengthSeconds,
      (hlsSegmentLengthSeconds) => savePlayback({hlsSegmentLengthSeconds}),
      {hint: t('settings.hlsSegmentLengthHint')},
    ),
    toggle(
      t('settings.hevcFmp4'),
      p.hevcFmp4Experiment,
      (hevcFmp4Experiment) => savePlayback({hevcFmp4Experiment}),
      {tag: t('settings.experiment'), hint: t('settings.hevcFmp4Hint')},
    ),
    toggle(
      t('settings.statsForNerds'),
      p.showPlaybackStats,
      (showPlaybackStats) => savePlayback({showPlaybackStats}),
      {group: t('settings.diagnostics'), hint: t('settings.statsForNerdsHint')},
    ),
    toggle(
      t('settings.statsWithLogs'),
      p.showPlaybackTraces,
      (showPlaybackTraces) => savePlayback({showPlaybackTraces}),
      {hint: t('settings.statsWithLogsHint')},
    ),
    action(
      t('settings.liveConnection'),
      () => push({route: 'liveConnection'}),
      undefined,
      {hint: t('settings.liveConnectionHint')},
    ),
    ...(p.showPlaybackStats && p.showPlaybackTraces
      ? [
          action(
            t('settings.developerTelemetry'),
            () => push({route: 'telemetry'}),
            undefined,
            {hint: t('settings.developerTelemetryHint')},
          ),
        ]
      : []),
  ];
}
function privacy({saveCrash, crash, push}: Context): Row[] {
  return [
    toggle(t('settings.crashUsage'), crash, saveCrash, {
      hint: t('settings.crashReportsHint'),
    }),
    action(t('settings.about'), () => push({route: 'about'}), version(), {
      hint: t('settings.aboutHint'),
    }),
  ];
}
const panels = {artwork, homeSections, subtitleAppearance: subtitleLook};
const builders = [watching, audio, appearance, servers, advanced, privacy];
export const buildRows = (c: Context, section: number, panel: Panel) =>
  panel === 'main' ? builders[section](c) : panels[panel](c);
