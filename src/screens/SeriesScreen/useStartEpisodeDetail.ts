import {useEffect, useState} from 'react';
import {getItemDetails} from '../../services/jellyfin';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import type {ServerProfile} from '../../services/storage';

const hasStreams = (episode: JellyfinMediaItem) =>
  !!episode.mediaSources?.some((source) => source.MediaStreams?.length);

/**
 * The episode the pill plays, with its media sources and streams. The episode
 * list may not carry them, so they are fetched once per start episode. Until
 * they arrive there is nothing (null), so no button is shown wrongly.
 */
export const useStartEpisodeDetail = (
  episode: JellyfinMediaItem | null,
  {serverUrl, accessToken, userId}: ServerProfile,
) => {
  const [loaded, setLoaded] = useState<JellyfinMediaItem | null>(null);
  const id = episode?.id;
  const listed = !!episode && hasStreams(episode);

  useEffect(() => {
    if (!id || listed) {
      return undefined;
    }
    let live = true;
    getItemDetails(serverUrl, accessToken, userId, id)
      .then((result) => live && setLoaded(result))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [id, listed, serverUrl, accessToken, userId]);

  if (!episode) {
    return null;
  }
  if (listed) {
    return episode;
  }
  return loaded?.id === episode.id
    ? {...episode, mediaSources: loaded.mediaSources}
    : null;
};
