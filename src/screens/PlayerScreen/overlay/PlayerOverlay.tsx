import React, {useEffect, useMemo, useRef, useState} from 'react';
import {StyleSheet, View} from 'react-native';
import {
  AstraPlayerButtons,
  AstraPlayerChapters,
  AstraPlayerChrome,
  AstraPlayerOptions,
  AstraPlayerPrompt,
  AstraSeekBar,
  BUTTONS_HEIGHT,
  CHAPTERS_HEIGHT,
} from '@astra/home-native';
import {t} from '../../../i18n';
import {getTrickplayInfo} from '../../../services/jellyfin/trickplay';
import type {TrickplayInfo} from '../../../services/jellyfin/trickplay';
import {trace} from '../../../services/logging/trace';
import {colors} from '../../../theme';
import type {PositionStore} from '../positionStore';
import type {ButtonId, OverlayState, PlayerUiState} from './contract';
import {encodeChapterPictures} from './chapterPictures';
import {visibleButtons} from './dispatch';
import {clockTime} from './format';
import {OverlayMedia, trickplaySheetUrl} from './mediaUrls';
import {optionsModel, promptModel} from './models';
import {optionsViewProps} from './optionsProps';
import {encodePalette} from './paletteCodec';
import {promptViewProps} from './promptProps';
import {playerPalette} from './palette';
import {trickplayTile} from './trickplay';
import type {HoldRing} from './transportHold';
import {useOverlayTimers} from './useOverlayTimers';

/** The playhead reaches the seek bar at most this often. */
export const POSITION_INTERVAL_MS = 250;
/** Space between the bottom rows and the screen's edge, in dp. */
const BOTTOM_MARGIN = 8;
const PEEK_MARGIN = 12;

const buttonLabel = (id: ButtonId, s: PlayerUiState): string => {
  switch (id) {
    case 'prevChapter':
      return t('player.previousChapter');
    case 'nextChapter':
      return t('player.nextChapter');
    case 'skipBack':
      return t('player.skipBack');
    case 'playPause':
      return s.paused ? t('player.play') : t('player.pause');
    case 'skipForward':
      return t('player.skipForward');
    case 'audioSubs':
      return t('player.audioSubtitles');
    case 'bitrate':
      return t('media.bitrate');
    case 'chapters':
      return t('detail.chapters');
    case 'next':
      return s.nextIsEpisode ? t('detail.nextEpisode') : t('player.upNext');
    case 'options':
      return t('player.options');
  }
};

export interface PlayerOverlayProps {
  state: PlayerUiState;
  overlay: OverlayState;
  /** From the adapter: changes with every key that used the controls. */
  activity: number;
  holdRing: HoldRing | null;
  noticeVisible: boolean;
  /** "Starting playback...": shown as the chrome's status line. */
  startingSpinner: boolean;
  /** The playhead; the overlay subscribes itself, at 4 Hz at most. */
  positionStore: PositionStore;
  /** Where the server's pictures come from; null for none (live, no frame yet). */
  media: OverlayMedia | null;
  /** True while the app is in the background: drop every picture. */
  releaseImages: boolean;
  /** The hide timer ran out. */
  onHide: () => void;
  /** A seek preview appeared while hidden. */
  onPeek: () => void;
}

/**
 * The playhead for the seek bar, updated at most four times a second and only
 * while `active`: a hidden overlay does no work.
 */
const usePosition = (store: PositionStore, active: boolean): number => {
  const [position, setPosition] = useState(store.get());
  useEffect(() => {
    if (!active) {
      return undefined;
    }
    setPosition(store.get());
    let last = Date.now();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = store.subscribe((seconds) => {
      const wait = POSITION_INTERVAL_MS - (Date.now() - last);
      if (wait <= 0) {
        last = Date.now();
        setPosition(seconds);
      } else if (timer === null) {
        timer = setTimeout(() => {
          timer = null;
          last = Date.now();
          setPosition(store.get());
        }, wait);
      }
    });
    return () => {
      unsubscribe();
      if (timer !== null) {
        clearTimeout(timer);
      }
    };
  }, [store, active]);
  return position;
};

/** The item's trickplay info, fetched once per item and dropped on release. */
const useTrickplayInfo = (
  media: OverlayMedia | null,
  release: boolean,
): TrickplayInfo | null => {
  const [info, setInfo] = useState<TrickplayInfo | null>(null);
  const serverUrl = media?.serverUrl;
  const accessToken = media?.accessToken;
  const itemId = media?.itemId;
  const mediaSourceId = media?.mediaSourceId;
  const userId = media?.userId;
  useEffect(() => {
    if (release || !serverUrl || !accessToken || !itemId || !mediaSourceId) {
      setInfo(null);
      return undefined;
    }
    const controller = new AbortController();
    getTrickplayInfo(
      serverUrl,
      accessToken,
      itemId,
      mediaSourceId,
      controller.signal,
      userId,
    )
      .then((next) => {
        if (!controller.signal.aborted) {
          setInfo(next);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setInfo(null);
        }
      });
    return () => controller.abort();
  }, [release, serverUrl, accessToken, itemId, mediaSourceId, userId]);
  return info;
};

/**
 * Draws nothing itself: mounts the native views for the current layer, one
 * layer at a time, and positions them. The Menu pop-up and the prompt come in
 * through the two render slots.
 */
export const PlayerOverlay = ({
  state,
  overlay,
  activity,
  holdRing,
  noticeVisible,
  startingSpinner,
  positionStore,
  media,
  releaseImages,
  onHide,
  onPeek,
}: PlayerOverlayProps) => {
  // Built once: the theme is written into `colors` before any screen loads.
  const rawPalette = useMemo(() => playerPalette(colors), []);
  const palette = useMemo(() => encodePalette({...rawPalette}), [rawPalette]);
  const {layer} = overlay;
  const seekPending = state.seekPreviewSec !== null || state.seekInProgress;
  const promptShowing = state.prompt.kind !== 'none';
  // The Menu pop-up covers the credits prompt, as it always has.
  const prompt =
    layer === 'options' && state.prompt.kind === 'credits'
      ? null
      : promptModel(state);

  useOverlayTimers({
    layer,
    playbackPinned:
      state.paused || state.buffering || state.starting || state.finished,
    seekPending,
    promptShowing,
    activity,
    onHide,
    onPeek,
  });

  const barVisible = !state.live && layer !== 'hidden';
  const positionSec = usePosition(positionStore, barVisible);
  const info = useTrickplayInfo(
    media && !state.live ? media : null,
    releaseImages,
  );

  const buttons = useMemo(
    () =>
      visibleButtons(state).map((id) => ({id, label: buttonLabel(id, state)})),
    // The labels follow the pause state, the next title and the chapter list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      state.live,
      state.paused,
      state.nextTitle,
      state.nextIsEpisode,
      state.chapters.length,
    ],
  );
  const chapterCards = useMemo(
    () =>
      state.chapters.map((chapter) => ({
        name: chapter.name,
        startLabel: clockTime(chapter.startSec),
      })),
    [state.chapters],
  );
  const chapterTicks = useMemo(
    () => state.chapters.map((chapter) => chapter.startSec),
    [state.chapters],
  );

  const preview = state.seekPreviewSec;
  // The chapters row cuts its pictures from the same sheets, so while it is
  // open the seek bar holds none: no thumbnail, and its sheets released.
  const chaptersOpen = layer === 'chapters';
  const thumb = useMemo(
    () =>
      media && info && preview !== null && !chaptersOpen
        ? trickplayTile(info, preview, (sheet, width) =>
            trickplaySheetUrl(media, sheet, width),
          )
        : null,
    [media, info, preview, chaptersOpen],
  );

  const chapterPictures = useMemo(
    () => (media ? encodeChapterPictures(media, state.chapters, info) : null),
    [media, state.chapters, info],
  );
  // Once per item, when the row first opens: do its chapters carry pictures?
  const tracedItem = useRef<string | null>(null);
  const tracedId = media?.itemId ?? null;
  useEffect(() => {
    if (layer !== 'chapters' || tracedItem.current === tracedId) {
      return;
    }
    tracedItem.current = tracedId;
    const tagged = state.chapters.filter((chapter) => chapter.imageTag).length;
    trace(
      'chapters.images',
      `count=${state.chapters.length} tagged=${tagged} trickplay=${
        info ? 'yes' : 'no'
      }`,
    );
  }, [layer, tracedId, state.chapters, info]);

  const showChrome =
    !state.live &&
    (layer !== 'hidden' ||
      holdRing !== null ||
      noticeVisible ||
      startingSpinner);
  const peek = layer === 'peek';
  const rowHeight = layer === 'chapters' ? CHAPTERS_HEIGHT : BUTTONS_HEIGHT;
  const hold = holdRing
    ? {
        kind:
          holdRing.kind === 'next' && !state.nextIsEpisode
            ? ('upNext' as const)
            : holdRing.kind,
        fillMs: holdRing.fillMs,
        label:
          holdRing.kind === 'startOver'
            ? t('player.startOver')
            : state.nextTitle === null
            ? t('player.noNextEpisode')
            : state.nextIsEpisode
            ? t('detail.nextEpisode')
            : t('player.upNext'),
      }
    : null;
  const delta = preview === null ? 0 : preview - positionSec;

  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      testID="player-overlay">
      {showChrome ? (
        <AstraPlayerChrome
          title={state.title}
          subtitle={state.subtitle}
          statusText={
            startingSpinner ? t('player.startingPlayback') : state.statusText
          }
          showTop={
            layer === 'controls' || layer === 'chapters' || startingSpinner
          }
          showBottom={layer !== 'hidden'}
          hold={hold}
          notice={noticeVisible ? t('player.noNextEpisode') : null}
          palette={palette}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      {barVisible ? (
        <AstraSeekBar
          positionSec={positionSec}
          durationSec={state.durationSec}
          previewSec={preview}
          chapterTicks={chapterTicks}
          variant={peek ? 'peek' : 'full'}
          focused={layer === 'controls' && overlay.focus === 'seekbar'}
          targetLabel={preview === null ? undefined : clockTime(preview)}
          stepLabel={
            preview === null
              ? undefined
              : `${delta < 0 ? '-' : '+'}${state.seekStepSec} s`
          }
          thumb={thumb}
          releaseImages={releaseImages || chaptersOpen}
          palette={palette}
          style={[
            styles.bottom,
            {bottom: peek ? PEEK_MARGIN : BOTTOM_MARGIN + rowHeight},
          ]}
        />
      ) : null}
      {barVisible && (layer === 'controls' || layer === 'options') ? (
        <AstraPlayerButtons
          buttons={buttons}
          focusIndex={
            layer === 'controls' && overlay.focus === 'buttons'
              ? overlay.buttonIndex
              : -1
          }
          paused={state.paused}
          seekStepSec={state.seekStepSec}
          palette={palette}
          style={[styles.bottom, {bottom: BOTTOM_MARGIN}]}
        />
      ) : null}
      {barVisible && layer === 'chapters' ? (
        <AstraPlayerChapters
          chapters={chapterCards}
          focusIndex={overlay.chapterIndex}
          pictures={chapterPictures}
          releaseImages={releaseImages}
          palette={palette}
          style={[styles.bottom, {bottom: BOTTOM_MARGIN}]}
        />
      ) : null}
      {layer === 'options' ? (
        <AstraPlayerOptions
          {...optionsViewProps(
            optionsModel(state, overlay.optionsPanel),
            overlay,
            rawPalette,
          )}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      {prompt ? (
        <AstraPlayerPrompt
          {...promptViewProps(prompt, overlay, palette)}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  bottom: {
    left: 0,
    position: 'absolute',
    right: 0,
  },
});
