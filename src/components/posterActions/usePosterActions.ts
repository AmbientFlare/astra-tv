import {useCallback} from 'react';
import {setFavorite, setPlayed} from '../../services/jellyfin/reporting';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import type {PosterActionId} from './actions';

export interface PosterActionSession {
  accessToken: string;
  serverUrl: string;
  userId: string;
}

export type PosterItemPatch = {id: string} & Partial<JellyfinMediaItem>;

/**
 * Applies the server-side poster actions. The change shows at once through
 * `onItemChanged` and is put back to the item's earlier values if the server
 * call fails.
 */
export const usePosterActions = (
  session: PosterActionSession,
  onItemChanged: (patch: PosterItemPatch) => void,
) => {
  const {serverUrl, accessToken, userId} = session;

  const run = useCallback(
    async (
      actionId: PosterActionId,
      item: JellyfinMediaItem,
    ): Promise<'done' | 'failed'> => {
      let patch: Partial<JellyfinMediaItem>;
      let revert: Partial<JellyfinMediaItem>;
      let send: () => Promise<void>;

      switch (actionId) {
        case 'markWatched':
          patch = {isPlayed: true, resumePositionTicks: 0};
          revert = {
            isPlayed: item.isPlayed,
            resumePositionTicks: item.resumePositionTicks,
          };
          send = () => setPlayed(serverUrl, accessToken, userId, item.id, true);
          break;
        case 'markUnwatched':
          patch = {isPlayed: false};
          revert = {isPlayed: item.isPlayed};
          send = () =>
            setPlayed(serverUrl, accessToken, userId, item.id, false);
          break;
        case 'favorite':
        case 'unfavorite': {
          const next = actionId === 'favorite';
          patch = {isFavorite: next};
          revert = {isFavorite: item.isFavorite};
          send = () =>
            setFavorite(serverUrl, accessToken, userId, item.id, next);
          break;
        }
        default:
          return 'failed';
      }

      onItemChanged({id: item.id, ...patch});
      try {
        await send();
        return 'done';
      } catch {
        onItemChanged({id: item.id, ...revert});
        return 'failed';
      }
    },
    [serverUrl, accessToken, userId, onItemChanged],
  );

  return {run};
};
