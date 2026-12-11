import type {JellyfinMediaItem} from '../../services/jellyfin/types';

/**
 * The remembered version of a title, if the title still has it. A pick the
 * server no longer lists is dropped so the server's default plays instead.
 */
export const rememberedSourceFor = (
  item: Pick<JellyfinMediaItem, 'mediaSources'>,
  pick: string | undefined,
): string | undefined => {
  if (!pick) {
    return undefined;
  }
  const sources = item.mediaSources;
  if (!sources || sources.length === 0) {
    return pick;
  }
  return sources.some((source) => source.Id === pick) ? pick : undefined;
};
