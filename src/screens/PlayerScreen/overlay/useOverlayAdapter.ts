import {useEffect, useRef, useState} from 'react';
import type {
  JellyfinMediaItem,
  JellyfinMediaTrack,
  JellyfinStreamInfo,
} from '../../../services/jellyfin';
import type {SleepTimerChoice} from '../../../services/sleepTimer';
import {episodeLabel} from '../playbackPolicy';
import {toUiKey} from '../remoteKeys';
import {chapterTarget} from './chapters';
import type {
  ChapterInfo,
  OverlayState,
  PlayerCommand,
  PlayerUiState,
  PromptState,
  TrackOption,
  UiKey,
} from './contract';
import {initialOverlay} from './contract';
import {DispatchResult, dispatchKey, visibleButtons} from './dispatch';
import {promptModel} from './models';
import {HoldRing, TransportHold} from './transportHold';

/**
 * A key already down this recently is a repeat. Held keys repeat about every
 * 200 ms after ~500 ms, so the window is wider than the first repeat's gap.
 */
export const REPEAT_WINDOW_MS = 800;
/**
 * A Media Controls call and the key press of one physical press arrive about
 * 40 ms apart (measured on the stick, Media Controls first). Within this window
 * the pair is one tap.
 */
export const MEDIA_CONTROLS_PAIR_MS = 250;

/** What the adapter needs from the screen. Every call reads the latest render. */
export interface PlayerSurface {
  isLive(): boolean;
  hasNext(): boolean;
  /** True when the screen would take a seek now (no prompt, session ready). */
  canSeek(): boolean;
  positionSec(): number;
  /** The pending seek target, if one is previewed. */
  pendingSeekSec(): number | null;
  chapters(): ChapterInfo[];
  togglePlay(): void;
  /** Today's one-step seek: requestSkip(undefined, direction). */
  skipStep(direction: 1 | -1): void;
  /** Ends acceleration for a held Left or Right. */
  releaseSeekKey(direction: 1 | -1): void;
  commitSeek(): void;
  cancelSeek(): void;
  seekToSeconds(seconds: number): void;
  selectAudio(index: number): void;
  selectSubtitle(index: number | null): void;
  setBitrate(bitrate: number | undefined): void;
  setSleep(choice: SleepTimerChoice): void;
  toggleStats(): void;
  toggleTraces(): void;
  playNext(): void;
  skipCredits(): void;
  dismissCredits(): void;
  declineUpNext(): void;
  changeChannel(direction: 1 | -1): void;
  askStop(): void;
  cancelStop(): void;
  stop(): void;
  retry(): void;
}

export interface OverlayAdapterDeps {
  surface: () => PlayerSurface;
  buildState: () => PlayerUiState;
  /** The overlay, the hold ring or the notice changed. */
  onChange: () => void;
  now?: () => number;
}

interface PendingTap {
  direction: 1 | -1;
  time: number;
}

/**
 * The overlay's logic without React: owns OverlayState and the transport hold,
 * turns TV events into commands, and runs the commands on the screen.
 */
export class OverlayAdapter {
  overlay: OverlayState = initialOverlay();
  ring: HoldRing | null = null;
  notice = false;
  /** Counts the keys that used the controls; each one restarts the hide timer. */
  activity = 0;
  readonly hold: TransportHold;
  private readonly down = new Map<UiKey, number>();
  private promptKind: PromptState['kind'] = 'none';
  // A tap done by one source, waiting for the other source's copy of the press.
  private mediaControlsTap: PendingTap | null = null;
  private keyTap: PendingTap | null = null;

  constructor(private readonly deps: OverlayAdapterDeps) {
    this.hold = new TransportHold({
      isLive: () => this.deps.surface().isLive(),
      hasNext: () => this.deps.surface().hasNext(),
      onRing: (ring) => {
        this.ring = ring;
        this.deps.onChange();
      },
      onNotice: (visible) => {
        this.notice = visible;
        this.deps.onChange();
      },
      onFire: (direction) => {
        const surface = this.deps.surface();
        surface.cancelSeek();
        if (direction === 1) {
          surface.playNext();
        } else {
          surface.seekToSeconds(0);
        }
      },
    });
  }

  private now() {
    return this.deps.now ? this.deps.now() : Date.now();
  }

  /** Puts the focus on the new prompt's default button when its kind changes. */
  syncPrompt(state: PlayerUiState): void {
    const kind = state.prompt.kind;
    if (kind === this.promptKind) {
      return;
    }
    this.promptKind = kind;
    if (kind !== 'none') {
      // syncPrompt also runs during render. Clear the ring without emitting.
      this.hold.cancel(false);
      this.ring = null;
    }
    const model = promptModel(state);
    this.overlay = {...this.overlay, promptIndex: model?.defaultIndex ?? 0};
  }

  /**
   * One TV event, after the screen's classify and 350 ms dedupe. Returns what
   * the dispatcher decided.
   */
  onKey(evt: {eventType?: string; eventKeyAction?: number}): DispatchResult {
    const now = this.now();
    const {key} = toUiKey(evt);
    const lastDown = this.down.get(key);
    const {phase} = toUiKey(
      evt,
      lastDown !== undefined && now - lastDown < REPEAT_WINDOW_MS,
    );
    if (phase === 'release') {
      this.down.delete(key);
    } else {
      this.down.set(key, now);
    }

    const state = this.deps.buildState();
    this.syncPrompt(state);

    if (key === 'rewind' || key === 'forward') {
      const direction = key === 'forward' ? 1 : -1;
      if (phase === 'release') {
        this.hold.release(direction);
      } else if (phase === 'repeat') {
        this.hold.repeat(direction);
      } else if (this.holdAllowed(state)) {
        this.hold.press(direction);
      }
    }

    const result = dispatchKey(
      this.overlay,
      state,
      key,
      phase,
      visibleButtons(state),
    );
    let changed = result.overlay !== this.overlay;
    this.overlay = result.overlay;
    if (!this.holdAllowed(state)) {
      this.hold.cancel();
    }
    if (result.restartHideTimer) {
      this.activity += 1;
      changed = true;
    }
    for (const command of result.commands) {
      if (
        command.type === 'transportTap' &&
        this.pairedWithMediaControls(command.direction)
      ) {
        continue;
      }
      if (command.type === 'transportTap') {
        this.keyTap = {direction: command.direction, time: now};
      }
      this.runCommand(command);
    }
    if (changed) {
      this.deps.onChange();
    }
    return result;
  }

  /** No hold under a prompt or the pop-up: the dispatcher swallows the key. */
  private holdAllowed(state: PlayerUiState) {
    return (
      state.prompt.kind === 'none' &&
      this.overlay.layer !== 'options' &&
      this.overlay.layer !== 'chapters'
    );
  }

  private pairedWithMediaControls(direction: 1 | -1) {
    const tap = this.mediaControlsTap;
    if (
      tap &&
      tap.direction === direction &&
      this.now() - tap.time < MEDIA_CONTROLS_PAIR_MS
    ) {
      // The Media Controls call already tapped for this press.
      this.mediaControlsTap = null;
      return true;
    }
    return false;
  }

  /** Media Controls Rewind or Fast forward. One tap per physical press. */
  mediaControlsTransport(direction: 1 | -1): void {
    const state = this.deps.buildState();
    this.syncPrompt(state);
    if (!this.holdAllowed(state) || !this.deps.surface().canSeek()) {
      this.mediaControlsTap = null;
      return;
    }
    if (this.hold.isHolding(direction)) {
      // A held key never chapter-jumps more than once.
      this.keyTap = null;
      return;
    }
    const key = this.keyTap;
    if (
      key &&
      key.direction === direction &&
      this.now() - key.time < MEDIA_CONTROLS_PAIR_MS
    ) {
      // The key press already tapped for this press.
      this.keyTap = null;
      return;
    }
    this.mediaControlsTap = {direction, time: this.now()};
    this.runCommand({type: 'transportTap', direction});
  }

  private transportTap(direction: 1 | -1): void {
    const surface = this.deps.surface();
    if (!surface.canSeek()) {
      return;
    }
    const pending = surface.pendingSeekSec();
    const from = pending ?? surface.positionSec();
    const target = chapterTarget(surface.chapters(), from, direction);
    if (target === null) {
      surface.skipStep(direction);
      return;
    }
    surface.cancelSeek();
    surface.seekToSeconds(target);
  }

  runCommand(command: PlayerCommand): void {
    const surface = this.deps.surface();
    switch (command.type) {
      case 'togglePlay':
        surface.togglePlay();
        break;
      case 'seekStep':
        if (command.phase === 'release') {
          surface.releaseSeekKey(command.direction);
        } else {
          surface.skipStep(command.direction);
        }
        break;
      case 'commitSeek':
        surface.commitSeek();
        break;
      case 'cancelSeek':
        surface.cancelSeek();
        break;
      case 'seekTo':
        surface.seekToSeconds(command.seconds);
        break;
      case 'startOver':
        surface.seekToSeconds(0);
        break;
      case 'transportTap':
        this.transportTap(command.direction);
        break;
      case 'selectAudio':
        surface.selectAudio(command.index);
        break;
      case 'selectSubtitle':
        surface.selectSubtitle(command.index);
        break;
      case 'setBitrate':
        surface.setBitrate(command.bitrate);
        break;
      case 'setSleep':
        surface.setSleep(command.choice);
        break;
      case 'toggleStats':
        surface.toggleStats();
        break;
      case 'toggleTraces':
        surface.toggleTraces();
        break;
      case 'playNext':
        surface.playNext();
        break;
      case 'skipCredits':
        surface.skipCredits();
        break;
      case 'dismissCredits':
        surface.dismissCredits();
        break;
      case 'declineUpNext':
        surface.declineUpNext();
        break;
      case 'changeChannel':
        surface.changeChannel(command.direction);
        break;
      case 'askStop':
        surface.askStop();
        break;
      case 'cancelStop':
        surface.cancelStop();
        break;
      case 'stop':
        surface.stop();
        break;
      case 'retry':
        surface.retry();
        break;
    }
  }

  /**
   * The screen asks for the controls (a pause, the end of the video, the
   * start of playback). Only a hidden or peeking overlay opens.
   */
  reveal(): void {
    if (this.overlay.layer === 'hidden' || this.overlay.layer === 'peek') {
      this.overlay = {...this.overlay, layer: 'controls', focus: 'seekbar'};
      this.activity += 1;
      this.deps.onChange();
    }
  }

  /** The hide timer ran out. Focus goes back to the seek bar. */
  hide(): void {
    const {layer} = this.overlay;
    if (layer === 'controls' || layer === 'peek') {
      this.overlay = {...this.overlay, layer: 'hidden', focus: 'seekbar'};
      this.deps.onChange();
    }
  }

  /** A seek preview appeared while hidden (voice, Media Controls). */
  peek(): void {
    if (this.overlay.layer === 'hidden') {
      this.overlay = {...this.overlay, layer: 'peek'};
      this.deps.onChange();
    }
  }

  /** The screen closed the Menu pop-up itself (a track pick that reloads). */
  closeOptions(): void {
    if (this.overlay.layer === 'options') {
      this.overlay = {...this.overlay, layer: 'hidden', focus: 'seekbar'};
      this.deps.onChange();
    }
  }

  dispose(): void {
    this.hold.dispose();
  }
}

/** The screen's state, as the pure builders read it. */
export interface ScreenState {
  positionSec: number;
  durationSec: number;
  isPaused: boolean;
  isBuffering: boolean;
  isStarting: boolean;
  playbackFinished: boolean;
  isLive: boolean;
  seekPreview: number | null;
  seekInProgress: boolean;
  scanStep: number | null;
  preferredSeekSeconds: number;
  item: JellyfinMediaItem;
  /** Already null when there is no onPlayNext to call. */
  nextEpisode: JellyfinMediaItem | null;
  currentStream: JellyfinStreamInfo | null;
  selectedAudioTrackIndex?: number;
  selectedSubtitleTrackIndex?: number;
  selectedBitrate?: number;
  preferredMaxBitrate?: number;
  statusText: string;
  sleepChoice: SleepTimerChoice;
  sleepMinutesLeft?: number;
  showStats: boolean;
  showTraces: boolean;
  ticksPerSecond: number;
  // Prompts, in the screen's own terms.
  connectionLost: boolean;
  connectionChecking: boolean;
  connectionStillOffline: boolean;
  sleeping: boolean;
  handoff: boolean;
  startupError: string | null;
  showExitConfirm: boolean;
  endPrompt:
    | {kind: 'confirm'}
    | {kind: 'countdown'; remainingSeconds: number}
    | null;
  creditsPrompt: boolean;
  /** The Menu pop-up is open; it hides the Skip credits pill. */
  optionsOpen: boolean;
}

/** Which prompt shows, in the order today's handler gave them priority. */
export const derivePrompt = (s: ScreenState): PromptState => {
  if (s.connectionLost) {
    return {
      kind: 'connectionLost',
      checking: s.connectionChecking,
      stillOffline: s.connectionStillOffline,
    };
  }
  if (s.sleeping) {
    return {kind: 'sleeping'};
  }
  if (s.handoff) {
    return {kind: 'handoff'};
  }
  if (s.startupError !== null) {
    return {kind: 'startupError', message: s.startupError};
  }
  if (s.showExitConfirm) {
    return {kind: 'exitConfirm'};
  }
  if (s.endPrompt && s.nextEpisode) {
    return {
      kind: 'upNext',
      secondsLeft:
        s.endPrompt.kind === 'countdown' ? s.endPrompt.remainingSeconds : null,
    };
  }
  if (s.creditsPrompt && !s.endPrompt && !s.optionsOpen) {
    return {kind: 'credits'};
  }
  return {kind: 'none'};
};

const trackOption = (track: JellyfinMediaTrack): TrackOption | null =>
  track.index === undefined
    ? null
    : {
        index: track.index,
        name: track.title,
        language: track.language,
        codec: track.codec,
        isDefault: Boolean(track.isDefault),
        reloads: Boolean(track.burnInRequired),
      };

const trackOptions = (tracks: JellyfinMediaTrack[] | undefined) =>
  (tracks ?? [])
    .map(trackOption)
    .filter((track): track is TrackOption => track !== null);

const streamInfoLine = (stream: JellyfinStreamInfo | null) =>
  stream
    ? [
        stream.width && stream.height
          ? `${stream.width}x${stream.height}`
          : undefined,
        stream.bitrate
          ? `${(stream.bitrate / 1000000).toFixed(1)} Mbps`
          : undefined,
        stream.playMethod,
      ]
        .filter(Boolean)
        .join('  •  ')
    : '';

/** Builds the overlay's view of the player from the screen's state. */
export const buildPlayerUiState = (s: ScreenState): PlayerUiState => {
  const episode = s.item.type === 'Episode' && Boolean(s.item.seriesName);
  return {
    positionSec: s.positionSec,
    durationSec: s.durationSec,
    paused: s.isPaused,
    buffering: s.isBuffering,
    starting: s.isStarting,
    finished: s.playbackFinished,
    live: s.isLive,
    seekPreviewSec: s.seekPreview,
    seekInProgress: s.seekInProgress,
    scanStep: s.scanStep,
    seekStepSec: s.scanStep ?? s.preferredSeekSeconds,
    title: episode ? s.item.seriesName ?? s.item.name : s.item.name,
    subtitle: episode
      ? episodeLabel(s.item)
      : s.item.productionYear
      ? String(s.item.productionYear)
      : undefined,
    statusText: s.statusText,
    nextTitle: s.nextEpisode ? episodeLabel(s.nextEpisode) : null,
    nextIsEpisode: s.nextEpisode ? s.nextEpisode.type === 'Episode' : false,
    audioTracks: trackOptions(s.currentStream?.audioTracks),
    subtitleTracks: trackOptions(s.currentStream?.subtitleTracks),
    selectedAudioIndex: s.selectedAudioTrackIndex ?? null,
    selectedSubtitleIndex: s.selectedSubtitleTrackIndex ?? null,
    selectedBitrate: s.selectedBitrate,
    preferredMaxBitrate: s.preferredMaxBitrate,
    chapters: (s.item.chapters ?? []).map((chapter) => ({
      name: chapter.name,
      startSec: chapter.startPositionTicks / s.ticksPerSecond,
      imageTag: chapter.imageTag,
    })),
    prompt: derivePrompt(s),
    sleep: {choice: s.sleepChoice, minutesLeft: s.sleepMinutesLeft},
    showStats: s.showStats,
    showTraces: s.showTraces,
    streamInfoLine: streamInfoLine(s.currentStream),
    isEpisode: s.item.type === 'Episode',
    itemName: s.item.name,
    itemType:
      s.item.type === 'Episode'
        ? 'episode'
        : s.item.type === 'Movie'
        ? 'movie'
        : 'other',
  };
};

export interface OverlayAdapterInput {
  screen: ScreenState;
  surface: PlayerSurface;
  /** Reads the playhead when a key arrives, not when the screen last rendered. */
  readPositionSec: () => number;
}

/**
 * The adapter for the screen. It renders with the playhead as of the screen's
 * last render (about once a second, as today); the chrome subscribes to the
 * position store for its own 4 Hz updates.
 */
export const useOverlayAdapter = (input: OverlayAdapterInput) => {
  const inputRef = useRef(input);
  inputRef.current = input;
  const [, setRevision] = useState(0);
  const adapterRef = useRef<OverlayAdapter | null>(null);
  if (adapterRef.current === null) {
    adapterRef.current = new OverlayAdapter({
      surface: () => inputRef.current.surface,
      buildState: () =>
        buildPlayerUiState({
          ...inputRef.current.screen,
          positionSec: inputRef.current.readPositionSec(),
          optionsOpen: adapterRef.current?.overlay.layer === 'options',
        }),
      onChange: () => setRevision((n) => n + 1),
    });
  }
  const adapter = adapterRef.current;
  useEffect(() => () => adapter.dispose(), [adapter]);

  const uiState = buildPlayerUiState({
    ...input.screen,
    optionsOpen: adapter.overlay.layer === 'options',
  });
  adapter.syncPrompt(uiState);
  return {
    adapter,
    uiState,
    overlay: adapter.overlay,
    holdRing: adapter.ring,
    noticeVisible: adapter.notice,
    /** "Starting playback…": isStarting with nothing else to say. Not a prompt. */
    startingSpinner:
      input.screen.isStarting &&
      !input.screen.connectionLost &&
      !input.screen.handoff &&
      input.screen.startupError === null,
    activity: adapter.activity,
    onKey: adapter.onKey.bind(adapter),
    runCommand: adapter.runCommand.bind(adapter),
    mediaControlsTransport: adapter.mediaControlsTransport.bind(adapter),
  };
};
