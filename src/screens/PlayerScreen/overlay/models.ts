import {t} from '../../../i18n';
import {SLEEP_TIMER_MINUTES} from '../../../services/sleepTimer';
import {qualityCaps} from '../../../services/jellyfin/playbackHelpers';
import type {
  OptionsColumn,
  OptionsPanel,
  PlayerCommand,
  PlayerUiState,
  TrackOption,
} from './contract';

/**
 * Two pure view models. They turn the player state into what the native views
 * draw and what Select does, and the dispatcher reads the same functions, so a
 * focus index and the row it points at can't drift apart. Copy comes from t()
 * as the old React Native pop-up and prompts used it.
 */

export interface OptionsRow {
  label: string;
  selected: boolean;
  badge?: {label: string; tone: 'instant' | 'reload'};
  /** What Select sends. */
  command: PlayerCommand;
  /** True when Select closes the panel: a sleep pick does, a track pick does not. */
  closes: boolean;
}

export interface OptionsColumnModel {
  id: OptionsColumn;
  heading: string;
  rows: OptionsRow[];
  /** Shown instead of rows when the column has none (no audio tracks). */
  emptyText?: string;
  hint?: string;
}

export interface OptionsModel {
  title: string;
  streamInfoLine: string;
  columns: OptionsColumnModel[];
  /** Columns the panel is laid out for, so a short panel keeps column width. */
  columnSlots: number;
}

const trackRow = (
  track: TrackOption,
  selected: boolean,
  command: PlayerCommand,
  withBadge: boolean,
): OptionsRow => ({
  label: track.name,
  selected,
  // A release mixes formats Astra draws itself with picture-based ones the
  // server paints into the video; the badge says which a pick costs.
  ...(withBadge
    ? {
        badge: track.reloads
          ? {label: t('player.reloads'), tone: 'reload' as const}
          : {label: t('player.instant'), tone: 'instant' as const},
      }
    : {}),
  command,
  closes: false,
});

const sleepRow = (
  label: string,
  s: PlayerUiState,
  choice: (typeof SLEEP_TIMER_MINUTES)[number] | 'endOfItem' | null,
): OptionsRow => ({
  label,
  selected: s.sleep.choice === choice,
  command: {type: 'setSleep', choice},
  closes: true,
});

const onOff = (on: boolean) => (on ? t('player.on') : t('player.off'));

/** The Menu pop-up (Playback Options), column by column. */
export const optionsModel = (
  s: PlayerUiState,
  panel: OptionsPanel = 'all',
): OptionsModel => {
  if (panel === 'bitrate') {
    const bitrate: OptionsColumnModel = {
      id: 'bitrate',
      heading: t('media.bitrate'),
      rows: qualityCaps.map((option) => ({
        label:
          option.bitrate === undefined && s.preferredMaxBitrate
            ? `${t('settings.maxBitrate')} (${(
                s.preferredMaxBitrate / 1000000
              ).toFixed(1)} Mbps)`
            : option.label,
        selected: option.bitrate === s.selectedBitrate,
        command: {type: 'setBitrate', bitrate: option.bitrate},
        closes: true,
      })),
    };

    return {
      title: t('settings.maxBitrate'),
      // Jellyfin's media-source dimensions and bitrate describe the input,
      // even when the delivered stream has been downscaled.
      streamInfoLine: s.streamInfoLine
        ? `${t('detail.source')} · ${s.streamInfoLine}`
        : '',
      columns: [bitrate],
      columnSlots: 2,
    };
  }
  const audio: OptionsColumnModel = {
    id: 'audio',
    heading: t('media.audio'),
    rows: s.audioTracks.map((track) =>
      trackRow(
        track,
        track.index === s.selectedAudioIndex,
        {type: 'selectAudio', index: track.index},
        false,
      ),
    ),
    ...(s.audioTracks.length ? {} : {emptyText: t('player.defaultAudio')}),
  };

  const subtitles: OptionsColumnModel = {
    id: 'subtitles',
    heading: t('player.subtitles'),
    rows: [
      {
        label: t('player.off'),
        selected: s.selectedSubtitleIndex === null,
        command: {type: 'selectSubtitle', index: null},
        closes: false,
      },
      ...s.subtitleTracks.map((track) =>
        trackRow(
          track,
          track.index === s.selectedSubtitleIndex,
          {type: 'selectSubtitle', index: track.index},
          true,
        ),
      ),
    ],
    hint: t('player.subtitleBadgeHint'),
  };

  const sleep: OptionsColumnModel = {
    id: 'sleep',
    heading: t('player.sleepTimer'),
    rows: [
      sleepRow(t('player.off'), s, null),
      ...SLEEP_TIMER_MINUTES.map((minutes) =>
        sleepRow(t('player.sleepMinutes', {minutes}), s, minutes),
      ),
      sleepRow(
        s.isEpisode
          ? t('player.sleepEndOfEpisode')
          : t('player.sleepEndOfVideo'),
        s,
        'endOfItem',
      ),
    ],
    hint:
      s.sleep.minutesLeft !== undefined
        ? t('player.sleepPausesIn', {minutes: s.sleep.minutesLeft})
        : s.sleep.choice === 'endOfItem'
        ? t('player.sleepPausesAtEnd')
        : t('player.sleepHint'),
  };

  const diagnostics: OptionsColumnModel = {
    id: 'diagnostics',
    heading: t('player.diagnostics'),
    rows: [
      {
        label: `${t('settings.statsForNerds')}: ${onOff(s.showStats)}`,
        selected: s.showStats,
        command: {type: 'toggleStats'},
        closes: false,
      },
      {
        label: `${t('settings.statsWithLogs')}: ${onOff(s.showTraces)}`,
        selected: s.showTraces,
        command: {type: 'toggleTraces'},
        closes: false,
      },
    ],
    hint: t('player.diagnosticsHint'),
  };

  const panels: Record<
    Exclude<OptionsPanel, 'bitrate'>,
    {title: string; columns: OptionsColumnModel[]}
  > = {
    all: {
      title: t('player.options'),
      columns: [audio, subtitles, sleep, diagnostics],
    },
    tracks: {title: t('player.audioSubtitles'), columns: [audio, subtitles]},
    settings: {title: t('player.options'), columns: [sleep, diagnostics]},
  };
  return {
    title: panels[panel].title,
    streamInfoLine: s.streamInfoLine,
    columns: panels[panel].columns,
    columnSlots: 4,
  };
};

export interface PromptButton {
  label: string;
  command: PlayerCommand;
}

export interface PromptModel {
  kind: Exclude<PlayerUiState['prompt']['kind'], 'none'>;
  title: string;
  /** A line under the title: the next title's name on the Up next card. */
  subtitle?: string;
  /** Paragraphs under the title and subtitle, in order. */
  body: string[];
  /** Left to right, in today's order. Empty for notices that only inform. */
  buttons: PromptButton[];
  defaultIndex: number;
  /** The Up next line that drains over `secondsLeft`. */
  progress?: {secondsLeft: number};
}

/** "Next Episode" before an episode; "Up next" before anything else. */
const nextLabel = (nextIsEpisode: boolean) =>
  nextIsEpisode ? t('detail.nextEpisode') : t('player.upNext');

const startupLine = (s: PlayerUiState) =>
  s.itemType === 'episode'
    ? t('player.couldNotStartEpisode')
    : s.itemType === 'movie'
    ? t('player.couldNotStartMovie')
    : t('player.couldNotStartItem');

/** The prompt on screen, or null. */
export const promptModel = (s: PlayerUiState): PromptModel | null => {
  const p = s.prompt;
  switch (p.kind) {
    case 'none':
      return null;
    case 'credits':
      return {
        kind: 'credits',
        title: t('player.credits'),
        body: [],
        buttons: [
          {label: t('player.skipCredits'), command: {type: 'skipCredits'}},
          // Absent when there is no next title to offer.
          ...(s.nextTitle !== null
            ? [
                {
                  label: nextLabel(s.nextIsEpisode),
                  command: {type: 'playNext'} as PlayerCommand,
                },
              ]
            : []),
        ],
        defaultIndex: 0,
      };
    case 'upNext': {
      const countdown = p.secondsLeft !== null;
      return {
        kind: 'upNext',
        title: countdown ? t('player.upNext') : t('player.continueWatching'),
        ...(s.nextTitle !== null ? {subtitle: s.nextTitle} : {}),
        body: [
          p.secondsLeft !== null
            ? t('player.playingIn', {seconds: p.secondsLeft})
            : s.nextIsEpisode
            ? t('player.pressNextEpisode')
            : t('player.pressUpNext'),
        ],
        buttons: [
          {
            label: countdown ? t('player.playNow') : nextLabel(s.nextIsEpisode),
            command: {type: 'playNext'},
          },
          {
            label: countdown ? t('common.cancel') : t('player.done'),
            command: {type: 'declineUpNext'},
          },
        ],
        defaultIndex: 0,
        ...(p.secondsLeft !== null
          ? {progress: {secondsLeft: p.secondsLeft}}
          : {}),
      };
    }
    case 'exitConfirm':
      return {
        kind: 'exitConfirm',
        title: t('player.stopConfirm'),
        body: [],
        // Stay first: the stick suite presses Right then Select to leave.
        buttons: [
          {label: t('player.stay'), command: {type: 'cancelStop'}},
          {label: t('player.leave'), command: {type: 'stop'}},
        ],
        defaultIndex: 0,
      };
    case 'sleeping':
      return {
        kind: 'sleeping',
        title: t('player.sleepEnded'),
        body: [t('player.sleepResume')],
        buttons: [],
        defaultIndex: 0,
      };
    case 'connectionLost':
      return {
        kind: 'connectionLost',
        title: t('connection.title'),
        body: [
          t('connection.body'),
          ...(p.stillOffline ? [t('connection.stillOffline')] : []),
        ],
        buttons: [
          {
            label: p.checking ? t('connection.checking') : t('common.retry'),
            command: {type: 'retry'},
          },
          {label: t('common.back'), command: {type: 'stop'}},
        ],
        defaultIndex: 0,
      };
    case 'startupError':
      return {
        kind: 'startupError',
        title: s.itemName,
        body: [startupLine(s), p.message],
        buttons: [
          {label: t('common.retry'), command: {type: 'retry'}},
          {label: t('common.back'), command: {type: 'stop'}},
        ],
        defaultIndex: 0,
      };
    case 'handoff':
      return {
        kind: 'handoff',
        title: t('player.startingNext'),
        body: [],
        buttons: [],
        defaultIndex: 0,
      };
  }
};
