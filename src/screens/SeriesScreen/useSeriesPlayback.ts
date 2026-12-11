import {useCallback, useState} from 'react';
import {hasVersions} from '../../components/versionPicker/versions';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import {
  clearVersionPick,
  readVersionPick,
  writeVersionPick,
} from '../../services/storage';
import {rememberedSourceFor} from '../PlayerScreen/versionPick';
import {pickRandom, shuffled} from './seriesModel';

export type SeriesPlayOptions = {
  mediaSourceId?: string;
  audioStreamIndex?: number;
  subtitleStreamIndex?: number;
  fromStart?: boolean;
  shuffleIds?: string[];
};

interface PlaybackOptions {
  onPlay?: (item: JellyfinMediaItem, options?: SeriesPlayOptions) => void;
  allEpisodes: () => Promise<JellyfinMediaItem[]>;
  /** Where focus goes back to when the version picker closes. */
  restoreFocus: () => void;
  onFailed: () => void;
}

/** What the viewer chose on the page for the episode the pill plays. */
export type EpisodeChoices = Pick<
  SeriesPlayOptions,
  'mediaSourceId' | 'audioStreamIndex' | 'subtitleStreamIndex'
>;

/**
 * Playing from the series page: an episode (asking which version when it has
 * several and none is remembered), a random one, or a shuffled run of all.
 */
export const useSeriesPlayback = ({
  onPlay,
  allEpisodes,
  restoreFocus,
  onFailed,
}: PlaybackOptions) => {
  const [picking, setPicking] = useState<JellyfinMediaItem | null>(null);

  const playEpisode = useCallback(
    async (episode: JellyfinMediaItem, choices: EpisodeChoices = {}) => {
      const stored = await readVersionPick(episode.id).catch(() => undefined);
      const remembered = rememberedSourceFor(episode, stored);
      const mediaSourceId = choices.mediaSourceId ?? remembered;
      if (stored && !remembered) {
        // The episode no longer has that version; let the default play.
        await clearVersionPick(episode.id).catch(() => undefined);
      }
      if (!mediaSourceId && hasVersions(episode)) {
        setPicking(episode);
        return;
      }
      onPlay?.(episode, {
        ...(mediaSourceId ? {mediaSourceId} : {}),
        ...(choices.audioStreamIndex !== undefined
          ? {audioStreamIndex: choices.audioStreamIndex}
          : {}),
        ...(choices.subtitleStreamIndex !== undefined
          ? {subtitleStreamIndex: choices.subtitleStreamIndex}
          : {}),
      });
    },
    [onPlay],
  );

  const pickVersion = useCallback(
    async (mediaSourceId: string) => {
      if (!picking) {
        return;
      }
      // Written first, so Watch Together plays the pick as well.
      await writeVersionPick(picking.id, mediaSourceId);
      setPicking(null);
      onPlay?.(picking, {mediaSourceId});
    },
    [onPlay, picking],
  );

  const closePicker = useCallback(() => {
    setPicking(null);
    restoreFocus();
  }, [restoreFocus]);

  const playRandom = useCallback(async () => {
    try {
      const episode = pickRandom(await allEpisodes(), Math.random);
      if (episode) {
        await playEpisode(episode);
      } else {
        onFailed();
      }
    } catch {
      onFailed();
    }
  }, [allEpisodes, onFailed, playEpisode]);

  const playShuffled = useCallback(async () => {
    try {
      const order = shuffled(await allEpisodes(), Math.random);
      if (order.length) {
        onPlay?.(order[0], {shuffleIds: order.map((episode) => episode.id)});
      } else {
        onFailed();
      }
    } catch {
      onFailed();
    }
  }, [allEpisodes, onFailed, onPlay]);

  return {
    picking,
    playEpisode,
    pickVersion,
    closePicker,
    playRandom,
    playShuffled,
  };
};
