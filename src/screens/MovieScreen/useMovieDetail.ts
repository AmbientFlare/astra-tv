import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  getItemDetails,
  dedupeItems,
  getSimilarItems,
  isMissingItemError,
} from '../../services/jellyfin';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import {ServerProfile} from '../../services/storage';
import {t} from '../../i18n';

/**
 * A movie's full detail, and the titles like it. The detail starts as the item the screen was opened with.
 */
export const useMovieDetail = (
  item: JellyfinMediaItem,
  serverProfile: ServerProfile,
) => {
  const [detail, setDetail] = useState(item);
  const [similar, setSimilar] = useState<JellyfinMediaItem[]>([]);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [isLoading, setLoading] = useState(false);
  const mountedRef = useRef(true);
  // Only the latest load lands: going to another movie and back can leave an
  // older one still in flight.
  const requestRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    const request = ++requestRef.current;
    const current = () => mountedRef.current && requestRef.current === request;
    setLoading(true);
    setErrorText(null);
    try {
      const result = await getItemDetails(
        serverProfile.serverUrl,
        serverProfile.accessToken,
        serverProfile.userId,
        item.id,
      );
      if (current()) {
        setDetail(result);
      }
    } catch (error) {
      if (current()) {
        // A server can drop an item between listing it and being asked for it.
        setErrorText(
          isMissingItemError(error)
            ? t('detail.itemGone')
            : error instanceof Error
            ? error.message
            : t('detail.loadItemFailed'),
        );
      }
    } finally {
      if (current()) {
        setLoading(false);
      }
    }
  }, [item.id, serverProfile]);

  // Another movie starts from its own item, with none of the last one's
  // similar titles.
  useEffect(() => {
    setDetail(item);
    setSimilar([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    let mounted = true;
    getSimilarItems(
      serverProfile.serverUrl,
      serverProfile.accessToken,
      item.id,
      serverProfile.userId,
    )
      .then((results) => mounted && setSimilar(results))
      .catch(() => mounted && setSimilar([]));
    return () => {
      mounted = false;
    };
  }, [item.id, serverProfile]);

  /** Lays a change (watched, favorite) over the detail so it shows at once. */
  const applyPatch = useCallback(
    (patch: {id: string} & Partial<JellyfinMediaItem>) =>
      setDetail((current) =>
        current.id === patch.id ? {...current, ...patch} : current,
      ),
    [],
  );

  // Copies of this movie, and of each other, from another server stay out.
  const shownSimilar = useMemo(
    () => dedupeItems(similar, [item]),
    [similar, item],
  );

  return {
    detail,
    similar: shownSimilar,
    errorText,
    isLoading,
    reload: load,
    applyPatch,
  };
};
