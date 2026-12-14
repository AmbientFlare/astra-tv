import type {SleepTimerChoice} from '../../../services/sleepTimer';

export type Layer = 'hidden' | 'peek' | 'controls' | 'options' | 'chapters';
export type ControlsFocus = 'seekbar' | 'buttons';
export type KeyPhase = 'press' | 'repeat' | 'release';
export type UiKey =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'select'
  | 'back'
  | 'menu'
  | 'playpause'
  | 'rewind'
  | 'forward'
  | 'info'
  | 'more'
  | 'channel_up'
  | 'channel_down'
  | 'other';
export type ButtonId =
  | 'prevChapter'
  | 'skipBack'
  | 'playPause'
  | 'skipForward'
  | 'nextChapter'
  | 'audioSubs'
  | 'chapters'
  | 'next'
  | 'bitrate'
  | 'options';
/** Which columns the options layer shows: both groups, or one of them. */
export type OptionsPanel = 'all' | 'tracks' | 'settings' | 'bitrate';
export type OptionsColumn =
  | 'audio'
  | 'subtitles'
  | 'sleep'
  | 'diagnostics'
  | 'bitrate';

export interface TrackOption {
  /** The stream index reloadWithTrack takes. */
  index: number;
  name: string;
  language?: string;
  codec?: string;
  isDefault: boolean;
  /** Subtitles: true when a pick reloads the stream. */
  reloads: boolean;
}
export interface ChapterInfo {
  name: string;
  startSec: number;
  imageTag?: string;
}

export type PromptState =
  | {kind: 'none'}
  | {kind: 'credits'}
  // null = confirm, no countdown
  | {kind: 'upNext'; secondsLeft: number | null}
  | {kind: 'exitConfirm'}
  | {kind: 'sleeping'}
  | {kind: 'connectionLost'; checking: boolean; stillOffline: boolean}
  | {kind: 'startupError'; message: string}
  // next title loading
  | {kind: 'handoff'};

export interface PlayerUiState {
  positionSec: number;
  durationSec: number;
  paused: boolean;
  buffering: boolean;
  starting: boolean;
  finished: boolean;
  live: boolean;
  seekPreviewSec: number | null;
  seekInProgress: boolean;
  scanStep: number | null;
  seekStepSec: number;
  title: string;
  subtitle?: string;
  statusText?: string;
  nextTitle: string | null;
  nextIsEpisode: boolean;
  audioTracks: TrackOption[];
  subtitleTracks: TrackOption[];
  selectedAudioIndex: number | null;
  selectedSubtitleIndex: number | null;
  selectedBitrate?: number;
  preferredMaxBitrate?: number;
  chapters: ChapterInfo[];
  prompt: PromptState;
  sleep: {choice: SleepTimerChoice; minutesLeft?: number};
  showStats: boolean;
  showTraces: boolean;
  streamInfoLine: string;
  isEpisode: boolean;
  /** The item's own name (an episode's title, not its series), for the startup panel. */
  itemName: string;
  /** Picks the startup error's first line: episode, movie or anything else. */
  itemType: 'episode' | 'movie' | 'other';
}

export type PlayerCommand =
  | {type: 'togglePlay'}
  | {type: 'seekStep'; direction: 1 | -1; phase: KeyPhase}
  | {type: 'commitSeek'}
  | {type: 'cancelSeek'}
  | {type: 'seekTo'; seconds: number}
  | {type: 'transportTap'; direction: 1 | -1}
  | {type: 'selectAudio'; index: number}
  | {type: 'selectSubtitle'; index: number | null}
  | {type: 'setBitrate'; bitrate: number | undefined}
  | {type: 'setSleep'; choice: SleepTimerChoice}
  | {type: 'toggleStats'}
  | {type: 'toggleTraces'}
  | {type: 'playNext'}
  | {type: 'startOver'}
  | {type: 'skipCredits'}
  | {type: 'dismissCredits'}
  | {type: 'declineUpNext'}
  | {type: 'changeChannel'; direction: 1 | -1}
  | {type: 'askStop'}
  | {type: 'cancelStop'}
  | {type: 'stop'}
  | {type: 'retry'};

export interface OverlayState {
  layer: Layer;
  focus: ControlsFocus;
  buttonIndex: number;
  /** Which panel the options layer shows. */
  optionsPanel: OptionsPanel;
  /** Index into optionsModel(s, optionsPanel).columns. */
  optionsColumn: number;
  optionsRow: number;
  chapterIndex: number;
  /** The focused button in the prompt on screen. */
  promptIndex: number;
}

export const initialOverlay = (): OverlayState => ({
  layer: 'hidden',
  focus: 'seekbar',
  buttonIndex: 0,
  optionsPanel: 'all',
  optionsColumn: 0,
  optionsRow: 0,
  chapterIndex: 0,
  promptIndex: 0,
});
