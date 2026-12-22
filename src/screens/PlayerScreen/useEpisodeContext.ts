import {useEffect, useRef, useState} from 'react';
import {
  getAdjacentEpisodes,
  getEpisodes,
  getItemDetails,
  getMediaSegments,
  JellyfinMediaItem,
  JellyfinMediaSegment,
} from '../../services/jellyfin';
import {trace} from '../../services/logging/trace';
import {getUserPreferences, UserPreferences} from '../../services/storage';
import {resolveNextEpisode} from '../../services/episodePlayback';
import {nextInCollection} from '../../services/jellyfin/collections';
import type {PlayOrder} from '../LibraryScreen/playOrder';
import type {ShuffleSource} from '../LibraryScreen/shuffleSource';
import {nextInShuffle} from './shuffleNext';

/** How long a film with no play order plays before its collections are read. */
const COLLECTION_LOOKUP_DELAY_MS = 20000;

interface EpisodeContextDeps {
  accessToken: string;
  item: JellyfinMediaItem;
  serverUrl: string;
  userId?: string;
  /**
   * A shuffled play order. The next episode is the id after this one in it,
   * and the end of the list has none.
   */
  shuffleIds?: string[];
  /** At the end of the order, a fresh one starts instead of none. */
  shuffleRepeat?: boolean;
  /** Where more of a library's order comes from at the end of this one. */
  shuffleSource?: ShuffleSource;
  /**
   * The films after this one on the page it was picked from. Next follows
   * it, and the end of it has none. Not a shuffle: nothing repeats.
   */
  playOrder?: PlayOrder;
  /** Called with the saved preferences once they are read. */
  onPreferences: (preferences: UserPreferences) => void;
}

/**
 * Credits and next-episode data are fetched once per item, off the playback
 * path. Any failure leaves that feature off for this video and touches
 * nothing else.
 */
export const useEpisodeContext = ({
  accessToken,
  item,
  serverUrl,
  userId,
  shuffleIds,
  shuffleRepeat,
  shuffleSource,
  playOrder,
  onPreferences,
}: EpisodeContextDeps) => {
  const [mediaSegments, setMediaSegments] = useState<JellyfinMediaSegment[]>(
    [],
  );
  const [nextEpisode, setNextEpisode] = useState<JellyfinMediaItem | null>(
    null,
  );
  // The shuffle order to carry on with after nextEpisode, when it changed.
  const [nextShuffleIds, setNextShuffleIds] = useState<string[] | undefined>();
  // The play order to carry on with after nextEpisode, when it changed.
  const [nextPlayOrderIds, setNextPlayOrderIds] = useState<
    string[] | undefined
  >();
  const onPreferencesRef = useRef(onPreferences);
  onPreferencesRef.current = onPreferences;

  const itemId = item.id;
  const itemType = item.type;
  const seriesId = item.seriesId;
  const seasonId = item.parentId;

  useEffect(() => {
    let mounted = true;
    let collectionRequest: AbortController | undefined;
    let collectionTimer: ReturnType<typeof setTimeout> | undefined;

    getUserPreferences()
      .then((preferences) => {
        if (mounted) {
          onPreferencesRef.current(preferences);
        }
      })
      .catch((error) => {
        console.warn('[Astra] Unable to read episode preferences:', error);
      });

    getMediaSegments(serverUrl, accessToken, itemId)
      .then((segments) => {
        trace(
          'credits.segments',
          `count=${segments.length} chapters=${item.chapters?.length ?? 0}`,
        );
        if (mounted) {
          setMediaSegments(segments);
        }
      })
      .catch((error) => {
        trace(
          'credits.segments',
          `error ${error instanceof Error ? error.message : String(error)}`,
        );
        console.warn('[Astra] Unable to load media segments:', error);
      });

    if (shuffleIds && userId) {
      // Any playable type: a library shuffle holds movies and videos too.
      nextInShuffle({
        itemId,
        order: shuffleIds,
        repeat: shuffleRepeat,
        source: shuffleSource,
      })
        .then(async (step) => {
          if (!step) {
            trace('nextEpisode.shuffle', 'none');
            return;
          }
          const next = await getItemDetails(
            serverUrl,
            accessToken,
            userId,
            step.nextId,
          );
          trace(
            'nextEpisode.shuffle',
            `next=${next.id}${step.order ? ' order=new' : ''}`,
          );
          if (mounted) {
            setNextEpisode(next);
            setNextShuffleIds(step.order);
          }
        })
        .catch((error) => {
          trace(
            'nextEpisode',
            `error ${error instanceof Error ? error.message : String(error)}`,
          );
          console.warn('[Astra] Unable to load the next shuffled item:', error);
        });
    } else if (itemType === 'Episode' && seriesId && userId) {
      const current = {
        id: itemId,
        indexNumber: item.indexNumber,
        parentIndexNumber: item.parentIndexNumber,
        seriesId,
      };
      const describe = (episode: JellyfinMediaItem | null) =>
        episode
          ? `s${episode.parentIndexNumber ?? '?'}e${
              episode.indexNumber ?? '?'
            } ${episode.locationType ?? ''}`.trim()
          : 'none';
      getAdjacentEpisodes(serverUrl, accessToken, userId, seriesId, itemId)
        .then(async (episodes) => {
          let next = resolveNextEpisode(episodes, current);
          const hasCurrent = episodes.some((episode) => episode.id === itemId);
          trace(
            'nextEpisode.adjacent',
            `candidates=${episodes.length} hasCurrent=${hasCurrent} ` +
              `next=${describe(next)}`,
          );
          // A server that does not understand AdjacentTo answers without the
          // current episode; the season list still names the next one.
          if (!next && seasonId && !hasCurrent) {
            const seasonEpisodes = await getEpisodes(
              serverUrl,
              accessToken,
              userId,
              seriesId,
              seasonId,
            );
            next = resolveNextEpisode(seasonEpisodes, current);
            trace(
              'nextEpisode.season',
              `candidates=${seasonEpisodes.length} next=${describe(next)}`,
            );
          }
          if (mounted) {
            setNextEpisode(next);
          }
        })
        .catch((error) => {
          trace(
            'nextEpisode',
            `error ${error instanceof Error ? error.message : String(error)}`,
          );
          console.warn('[Astra] Unable to resolve the next episode:', error);
        });
    } else if (playOrder && userId) {
      // Everything the page source has read, so asking again from this
      // film never reads past a page it already has.
      nextInShuffle({
        itemId,
        order: playOrder.source?.known() ?? playOrder.ids,
        repeat: false,
        source: playOrder.source,
      })
        .then(async (step) => {
          if (!step) {
            trace('nextEpisode.order', 'none');
            return;
          }
          const next = await getItemDetails(
            serverUrl,
            accessToken,
            userId,
            step.nextId,
          );
          trace(
            'nextEpisode.order',
            `next=${next.id}${step.order ? ' order=new' : ''}`,
          );
          if (mounted) {
            setNextEpisode(next);
            setNextPlayOrderIds(step.order);
          }
        })
        .catch((error) => {
          trace(
            'nextEpisode',
            `error ${error instanceof Error ? error.message : String(error)}`,
          );
          console.warn('[Astra] Unable to load the next film:', error);
        });
    } else if (itemType === 'Movie' && !playOrder && userId) {
      // Reading every collection is many requests; it waits until the
      // stream has started.
      collectionTimer = setTimeout(() => {
        collectionRequest = new AbortController();
        nextInCollection(
          serverUrl,
          accessToken,
          userId,
          itemId,
          collectionRequest.signal,
        )
          .then(async (nextId) => {
            if (!mounted) return;
            if (!nextId) {
              trace('nextEpisode.collection', 'none');
              return;
            }
            const next = await getItemDetails(
              serverUrl,
              accessToken,
              userId,
              nextId,
            );
            trace('nextEpisode.collection', `next=${next.id}`);
            if (mounted) {
              setNextEpisode(next);
            }
          })
          .catch((error) => {
            trace(
              'nextEpisode',
              `error ${error instanceof Error ? error.message : String(error)}`,
            );
            console.warn('[Astra] Unable to load the next film:', error);
          });
      }, COLLECTION_LOOKUP_DELAY_MS);
    } else {
      trace(
        'nextEpisode',
        `skipped type=${itemType} series=${Boolean(seriesId)} user=${Boolean(
          userId,
        )}`,
      );
    }

    return () => {
      mounted = false;
      clearTimeout(collectionTimer);
      collectionRequest?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken, itemId, itemType, seasonId, seriesId, serverUrl, userId]);

  return {mediaSegments, nextEpisode, nextShuffleIds, nextPlayOrderIds};
};
