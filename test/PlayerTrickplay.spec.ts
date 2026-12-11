import {trickplayTile} from '../src/screens/PlayerScreen/overlay/trickplay';
import type {TrickplayInfo} from '../src/services/jellyfin/trickplay';

const info: TrickplayInfo = {
  Width: 320,
  Height: 180,
  TileWidth: 10,
  TileHeight: 10,
  ThumbnailCount: 215,
  Interval: 10000,
};
const url = (sheet: number, width: number) => `sheet/${width}/${sheet}.jpg`;

describe('trickplayTile', () => {
  it('places the first tile at the sheet origin', () => {
    expect(trickplayTile(info, 0, url)).toEqual({
      thumbUrl: 'sheet/320/0.jpg',
      thumbX: 0,
      thumbY: 0,
      thumbW: 320,
      thumbH: 180,
      thumbSheetW: 3200,
      thumbSheetH: 1800,
    });
  });

  it('walks across a row, then down', () => {
    // 35 s is thumbnail 3 (row 0, column 3); 120 s is thumbnail 12.
    expect(trickplayTile(info, 35, url)).toMatchObject({thumbX: 960, thumbY: 0});
    expect(trickplayTile(info, 120, url)).toMatchObject({
      thumbX: 640,
      thumbY: 180,
    });
  });

  it('moves to the next sheet after a full grid', () => {
    expect(trickplayTile(info, 1000, url)).toMatchObject({
      thumbUrl: 'sheet/320/1.jpg',
      thumbX: 0,
      thumbY: 0,
    });
  });

  it('sizes the last sheet by what it holds', () => {
    // 215 thumbnails: sheet 2 holds 15, which is two rows of ten.
    expect(trickplayTile(info, 2149, url)).toMatchObject({
      thumbUrl: 'sheet/320/2.jpg',
      thumbSheetW: 3200,
      thumbSheetH: 360,
    });
    const few = {...info, ThumbnailCount: 4};
    expect(trickplayTile(few, 0, url)).toMatchObject({
      thumbSheetW: 1280,
      thumbSheetH: 180,
    });
  });

  it('clamps times outside the media', () => {
    expect(trickplayTile(info, -5, url)).toEqual(trickplayTile(info, 0, url));
    expect(trickplayTile(info, 99999, url)).toMatchObject({
      thumbUrl: 'sheet/320/2.jpg',
      thumbX: 4 * 320,
      thumbY: 180,
    });
  });

  it('gives null for missing, invalid or oversized info and bad times', () => {
    expect(trickplayTile(null, 5, url)).toBeNull();
    expect(trickplayTile({...info, Interval: 0}, 5, url)).toBeNull();
    expect(trickplayTile({...info, Width: 1000}, 5, url)).toBeNull();
    expect(trickplayTile(info, NaN, url)).toBeNull();
  });
});
