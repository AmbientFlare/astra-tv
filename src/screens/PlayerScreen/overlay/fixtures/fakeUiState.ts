import type {PlayerUiState} from '../contract';

/** Invented titles only: this repo is public. */
const base: PlayerUiState = {
  positionSec: 0,
  durationSec: 0,
  paused: false,
  buffering: false,
  starting: false,
  finished: false,
  live: false,
  seekPreviewSec: null,
  seekInProgress: false,
  scanStep: null,
  seekStepSec: 10,
  title: '',
  nextTitle: null,
  nextIsEpisode: false,
  audioTracks: [],
  subtitleTracks: [],
  selectedAudioIndex: null,
  selectedSubtitleIndex: null,
  chapters: [],
  prompt: {kind: 'none'},
  sleep: {choice: null},
  showStats: false,
  showTraces: false,
  streamInfoLine: '',
  isEpisode: false,
  itemName: '',
  itemType: 'other',
};

export const withState = (
  state: PlayerUiState,
  patch: Partial<PlayerUiState>,
): PlayerUiState => ({...state, ...patch});

/** A paused episode: two audio tracks, three subtitle tracks, five chapters. */
export const pausedEpisode: PlayerUiState = {
  ...base,
  positionSec: 1500,
  durationSec: 2700,
  paused: true,
  seekStepSec: 30,
  title: 'Sample Show',
  subtitle: 'S1 E4 · The Sample Episode',
  nextTitle: 'Sample Show S1 E5',
  nextIsEpisode: true,
  audioTracks: [
    {
      index: 1,
      name: 'English 5.1',
      language: 'eng',
      codec: 'eac3',
      isDefault: true,
      reloads: false,
    },
    {
      index: 2,
      name: 'Spanish 2.0',
      language: 'spa',
      codec: 'aac',
      isDefault: false,
      reloads: false,
    },
  ],
  subtitleTracks: [
    {
      index: 3,
      name: 'English',
      language: 'eng',
      codec: 'subrip',
      isDefault: false,
      reloads: false,
    },
    {
      index: 4,
      name: 'Spanish',
      language: 'spa',
      codec: 'subrip',
      isDefault: false,
      reloads: false,
    },
    {
      index: 5,
      name: 'English (image)',
      language: 'eng',
      codec: 'pgssub',
      isDefault: false,
      reloads: true,
    },
  ],
  selectedAudioIndex: 1,
  selectedSubtitleIndex: null,
  chapters: [
    {name: 'Opening', startSec: 0},
    {name: 'Chapter 2', startSec: 400},
    {name: 'Chapter 3', startSec: 900},
    {name: 'Chapter 4', startSec: 1500},
    {name: 'Chapter 5', startSec: 2100},
  ],
  streamInfoLine: '1080p · HEVC · Direct play',
  isEpisode: true,
  itemName: 'The Sample Episode',
  itemType: 'episode',
};

/** A pending seek, 90 s ahead of the playhead, on the episode above. */
export const pendingSeek: PlayerUiState = {
  ...pausedEpisode,
  paused: false,
  positionSec: 1500,
  seekPreviewSec: 1590,
  scanStep: null,
};

/** The Up next card counting down at the end of an episode. */
export const upNextCountdown: PlayerUiState = {
  ...pausedEpisode,
  paused: false,
  positionSec: 2690,
  finished: true,
  prompt: {kind: 'upNext', secondsLeft: 8},
};

/** A movie: no chapters, no next title. */
export const movieNoChapters: PlayerUiState = {
  ...base,
  positionSec: 3000,
  durationSec: 6000,
  seekStepSec: 30,
  title: 'Sample Movie',
  itemName: 'Sample Movie',
  itemType: 'movie',
  audioTracks: [
    {
      index: 1,
      name: 'English 5.1',
      language: 'eng',
      codec: 'eac3',
      isDefault: true,
      reloads: false,
    },
  ],
  selectedAudioIndex: 1,
  streamInfoLine: '1080p · H.264 · Direct play',
};

/** A live channel: no seek bar, no buttons. */
export const liveChannel: PlayerUiState = {
  ...base,
  live: true,
  title: 'Sample Channel',
  itemName: 'Sample Channel',
  subtitle: 'Sample Now Playing',
};
