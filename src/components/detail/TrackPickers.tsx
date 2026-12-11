import React, {useCallback, useMemo, useRef, useState} from 'react';
import {t} from '../../i18n';
import {writeVersionPick} from '../../services/storage';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import {VersionPicker} from '../versionPicker/VersionPicker';
import {audioOptions, subtitleOptions} from '../versionPicker/tracks';
import {versionOptions} from '../versionPicker/versions';
import type {TrackButtonId} from './TrackButtons';
import type {useTrackChoices} from './useTrackChoices';

type Choices = ReturnType<typeof useTrackChoices>;

/**
 * Which picker is open, and what a pick does: it sets the choice, closes the
 * picker and returns focus to the button that opened it. It never plays.
 */
export const useTrackPickers = (
  detail: JellyfinMediaItem,
  tracks: Choices,
  focusAfterOpen: (target: React.RefObject<any>) => unknown,
) => {
  const [open, setOpen] = useState<TrackButtonId | null>(null);
  const source = useRef<any>(null);
  const audio = useRef<any>(null);
  const subtitles = useRef<any>(null);
  // One object for the page's life, so props built from it stay the same.
  const refs = useMemo(
    () => ({source, audio, subtitles}),
    [source, audio, subtitles],
  );

  const close = () => {
    if (open) {
      focusAfterOpen(refs[open]);
    }
    setOpen(null);
  };

  const pickSource = async (mediaSourceId: string) => {
    // Written first, so Watch Together plays the pick as well.
    await writeVersionPick(detail.id, mediaSourceId);
    tracks.pickSource(mediaSourceId);
    close();
  };
  const pickAudio = (id: string) => {
    tracks.setAudioIndex(Number(id));
    close();
  };
  const pickSubtitles = (id: string) => {
    tracks.setSubtitleIndex(Number(id));
    close();
  };

  return {
    open,
    setOpen: useCallback((id: TrackButtonId | null) => setOpen(id), []),
    refs,
    close,
    pickSource,
    pickAudio,
    pickSubtitles,
  };
};

interface TrackPickersProps {
  detail: JellyfinMediaItem;
  tracks: Choices;
  pickers: ReturnType<typeof useTrackPickers>;
}

/** The open one of the Source, Audio and Subtitles pickers. */
export const TrackPickers = ({detail, tracks, pickers}: TrackPickersProps) => (
  <>
    {pickers.open === 'source' ? (
      <VersionPicker
        title={t('detail.sourcePickerTitle')}
        options={versionOptions(detail, tracks.source?.Id ?? undefined)}
        onPick={pickers.pickSource}
        onClose={pickers.close}
      />
    ) : null}
    {pickers.open === 'audio' ? (
      <VersionPicker
        title={t('detail.audioPickerTitle')}
        options={audioOptions(tracks.source, tracks.audioIndex)}
        onPick={pickers.pickAudio}
        onClose={pickers.close}
        testIDPrefix="audio-option-"
      />
    ) : null}
    {pickers.open === 'subtitles' ? (
      <VersionPicker
        title={t('detail.subtitlesPickerTitle')}
        options={subtitleOptions(tracks.source, tracks.subtitleIndex)}
        onPick={pickers.pickSubtitles}
        onClose={pickers.close}
        testIDPrefix="subtitle-option-"
      />
    ) : null}
  </>
);
