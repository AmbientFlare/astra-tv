import type {SleepTimerChoice} from '../../../services/sleepTimer';

export type Layer = 'hidden' | 'peek' | 'controls' | 'options' | 'chapters';
export type ControlsFocus = 'seekbar' | 'buttons';
export type SheetPane = 'rail' | 'choices';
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
  | 'skipBack'
  | 'playPause'
  | 'skipForward'
  | 'audioSubs'
  | 'chapters'
  | 'next'
  | 'options';
export type SheetSection = 'audio' | 'subtitles' | 'sleep' | 'stats';
export type StatsLevel = 'off' | 'on' | 'logs';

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
  chapters: ChapterInfo[];
  prompt: PromptState;
  sleep: {choice: SleepTimerChoice; minutesLeft?: number};
  statsLevel: StatsLevel;
  streamInfoLine: string;
  isEpisode: boolean;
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
  | {type: 'setSleep'; choice: SleepTimerChoice}
  | {type: 'setStats'; level: StatsLevel}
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
  sheetPane: SheetPane;
  /** Focus memory for the session. */
  sheetSection: SheetSection;
}

export const initialOverlay = (): OverlayState => ({
  layer: 'hidden',
  focus: 'seekbar',
  buttonIndex: 0,
  sheetPane: 'rail',
  sheetSection: 'audio',
});
