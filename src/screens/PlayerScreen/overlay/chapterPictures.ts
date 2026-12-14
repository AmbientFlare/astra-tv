import type {TrickplayInfo} from '../../../services/jellyfin/trickplay';
import type {ChapterInfo} from './contract';
import {chapterImageUrl, OverlayMedia, trickplaySheetUrl} from './mediaUrls';
import {escapeField} from './optionsProps';
import {trickplayTile} from './trickplay';

/**
 * Where each chapter card's picture comes from, as the `pictures` prop of
 * <AstraPlayerChapters>. One string, so a change is one prop and C++ parses
 * it once. Format (also in kepler/player/AstraPlayerChaptersViewManager.h):
 *
 *   CP1                                          header, always first
 *   U|<url>                                      the server's chapter image
 *   T|<sheet url>|x|y|w|h|sheetW|sheetH          a trickplay tile, in sheet px
 *   -                                            no picture
 *
 * One record per chapter, in the order of the chapters, separated by a real
 * newline. Fields are escaped as in optionsProps.ts.
 */
export const CHAPTER_PICTURES_VERSION = 'CP1';

export const encodeChapterPictures = (
  media: OverlayMedia,
  chapters: readonly ChapterInfo[],
  trickplay: TrickplayInfo | null,
): string => {
  const sheetUrl = (sheet: number, width: number) =>
    trickplaySheetUrl(media, sheet, width);
  const lines = [CHAPTER_PICTURES_VERSION];
  chapters.forEach((chapter, index) => {
    const url = chapterImageUrl(media, index, chapter.imageTag);
    if (url) {
      lines.push(`U|${escapeField(url)}`);
      return;
    }
    const tile = trickplayTile(trickplay, chapter.startSec, sheetUrl);
    if (tile) {
      lines.push(
        [
          'T',
          escapeField(tile.thumbUrl),
          tile.thumbX,
          tile.thumbY,
          tile.thumbW,
          tile.thumbH,
          tile.thumbSheetW,
          tile.thumbSheetH,
        ].join('|'),
      );
      return;
    }
    lines.push('-');
  });
  return lines.join('\n');
};
