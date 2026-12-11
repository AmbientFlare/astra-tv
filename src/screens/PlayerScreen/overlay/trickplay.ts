import type {TrickplayInfo} from '../../../services/jellyfin/trickplay';

/** The seek bar's flat thumbnail props; see AstraSeekBarSpec. */
export interface ThumbProps {
  thumbUrl: string;
  /** The tile's left and top inside the sheet, in sheet pixels. */
  thumbX: number;
  thumbY: number;
  thumbW: number;
  thumbH: number;
  /** The sheet's real size; the last sheet has fewer rows than the rest. */
  thumbSheetW: number;
  thumbSheetH: number;
}

const valid = (info: TrickplayInfo) => {
  const ok = [
    info.Width,
    info.Height,
    info.TileWidth,
    info.TileHeight,
    info.ThumbnailCount,
    info.Interval,
  ].every((n) => Number.isSafeInteger(n) && n > 0);
  if (!ok) {
    return false;
  }
  const width = info.Width * info.TileWidth;
  const height = info.Height * info.TileHeight;
  return width <= 4096 && height <= 4096 && width * height <= 8000000;
};

/**
 * The tile to show for `seconds`, as flat props. The index and tile position
 * are the maths SeekThumbnail uses. `sheetUrl(sheet, width)` builds the
 * sheet's address. Null when there is nothing valid to show.
 */
export const trickplayTile = (
  info: TrickplayInfo | null,
  seconds: number,
  sheetUrl: (sheet: number, width: number) => string,
): ThumbProps | null => {
  if (!info || !valid(info) || !Number.isFinite(seconds)) {
    return null;
  }
  const index = Math.min(
    info.ThumbnailCount - 1,
    Math.max(0, Math.floor((seconds * 1000) / info.Interval)),
  );
  const perSheet = info.TileWidth * info.TileHeight;
  const sheet = Math.floor(index / perSheet);
  const within = index % perSheet;
  // The last sheet holds only what is left, so it may be shorter, and with a
  // single row narrower, than the grid.
  const inSheet = Math.min(perSheet, info.ThumbnailCount - sheet * perSheet);
  const cols = Math.min(info.TileWidth, inSheet);
  const rows = Math.ceil(inSheet / info.TileWidth);
  return {
    thumbUrl: sheetUrl(sheet, info.Width),
    thumbX: (within % info.TileWidth) * info.Width,
    thumbY: Math.floor(within / info.TileWidth) * info.Height,
    thumbW: info.Width,
    thumbH: info.Height,
    thumbSheetW: cols * info.Width,
    thumbSheetH: rows * info.Height,
  };
};
