import {useEffect, useState} from 'react';
import {audioStreams, subtitleStreams} from '../versionPicker/tracks';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import {readVersionPick} from '../../services/storage';
import {rememberedSourceFor} from '../../screens/PlayerScreen/versionPick';

/**
 * What the viewer has chosen to play on a detail page: the source, then an
 * audio and a subtitle stream of it. Stream indexes belong to one source, so
 * a different source starts them over.
 */
export const useTrackChoices = (detail: JellyfinMediaItem) => {
  const [stored, setStored] = useState<string | undefined>(undefined);
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const [audioIndex, setAudioIndex] = useState<number | undefined>(undefined);
  const [subtitleIndex, setSubtitleIndex] = useState<number | undefined>(
    undefined,
  );

  useEffect(() => {
    // Choices belong to one title; another one starts them over.
    setStored(undefined);
    setPicked(undefined);
    setAudioIndex(undefined);
    setSubtitleIndex(undefined);
    let live = true;
    readVersionPick(detail.id)
      .then((pick) => live && setStored(pick))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [detail.id]);

  const sources = detail.mediaSources;
  const chosenId = picked ?? rememberedSourceFor(detail, stored);
  const source = sources?.find((one) => one.Id === chosenId) ?? sources?.[0];

  const pickSource = (id: string) => {
    if (id !== source?.Id) {
      setAudioIndex(undefined);
      setSubtitleIndex(undefined);
    }
    setPicked(id);
  };

  return {
    source,
    pickedSourceId: picked,
    audioIndex,
    subtitleIndex,
    hasAudioChoice: audioStreams(source).length > 1,
    hasSubtitles: subtitleStreams(source).length > 0,
    pickSource,
    setAudioIndex,
    setSubtitleIndex,
  };
};
