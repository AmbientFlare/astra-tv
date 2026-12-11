import {
  buildUrl,
  normalizeServerUrl,
  tokenQuery,
} from '../../../services/jellyfin/http';

/** What the overlay needs to ask the server for its pictures. */
export interface OverlayMedia {
  serverUrl: string;
  accessToken: string;
  itemId: string;
  mediaSourceId: string;
  userId?: string;
}

/**
 * A trickplay sheet's address. The native image loader sends no headers, so
 * the token rides in the URL, as it does for every other picture.
 */
export const trickplaySheetUrl = (
  media: OverlayMedia,
  sheet: number,
  width: number,
): string =>
  buildUrl(
    normalizeServerUrl(media.serverUrl),
    `Videos/${encodeURIComponent(
      media.itemId,
    )}/Trickplay/${width}/${sheet}.jpg`,
    {mediaSourceId: media.mediaSourceId, ...tokenQuery(media.accessToken)},
  );

/** A chapter's still, sized for its card. Null when the server has none. */
export const chapterImageUrl = (
  media: OverlayMedia,
  index: number,
  imageTag: string | undefined,
): string | null =>
  imageTag
    ? buildUrl(
        normalizeServerUrl(media.serverUrl),
        `Items/${encodeURIComponent(media.itemId)}/Images/Chapter/${index}`,
        {
          fillWidth: 320,
          quality: 85,
          tag: imageTag,
          ...tokenQuery(media.accessToken),
        },
      )
    : null;
