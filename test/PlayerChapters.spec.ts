import {chapterTarget} from '../src/screens/PlayerScreen/overlay/chapters';
import {encodeChapterPictures} from '../src/screens/PlayerScreen/overlay/chapterPictures';
import {
  chapterImageUrl,
  trickplaySheetUrl,
} from '../src/screens/PlayerScreen/overlay/mediaUrls';
import {trickplayTile} from '../src/screens/PlayerScreen/overlay/trickplay';
import type {TrickplayInfo} from '../src/services/jellyfin/trickplay';

const chapters = [
  {name: 'A', startSec: 0},
  {name: 'B', startSec: 100},
  {name: 'C', startSec: 200},
];

describe('chapterTarget', () => {
  it('returns null with no chapters', () => {
    expect(chapterTarget([], 50, 1)).toBeNull();
    expect(chapterTarget([], 50, -1)).toBeNull();
  });

  it('forward jumps to the next chapter start', () => {
    expect(chapterTarget(chapters, 50, 1)).toBe(100);
    expect(chapterTarget(chapters, 100, 1)).toBe(200);
  });

  it('forward skips a start less than 0.5 s ahead', () => {
    expect(chapterTarget(chapters, 99.6, 1)).toBe(200);
    expect(chapterTarget(chapters, 99.4, 1)).toBe(100);
  });

  it('forward in the last chapter returns null', () => {
    expect(chapterTarget(chapters, 250, 1)).toBeNull();
  });

  it('rewind more than 3 s into a chapter goes to its start', () => {
    expect(chapterTarget(chapters, 104, -1)).toBe(100);
  });

  it('rewind within 3 s of a chapter start goes to the previous one', () => {
    expect(chapterTarget(chapters, 102, -1)).toBe(0);
    expect(chapterTarget(chapters, 203, -1)).toBe(100);
  });

  it('rewind in the first chapter goes to 0', () => {
    expect(chapterTarget(chapters, 2, -1)).toBe(0);
    expect(chapterTarget(chapters, 50, -1)).toBe(0);
  });

  it('rewind before the first chapter start goes to 0', () => {
    expect(chapterTarget([{name: 'A', startSec: 10}], 5, -1)).toBe(0);
  });

  it('sorts chapters defensively and leaves the input alone', () => {
    const shuffled = [chapters[2], chapters[0], chapters[1]];
    expect(chapterTarget(shuffled, 50, 1)).toBe(100);
    expect(chapterTarget(shuffled, 150, -1)).toBe(100);
    expect(shuffled[0].name).toBe('C');
  });
});

describe('encodeChapterPictures', () => {
  const media = {
    serverUrl: 'https://server.example',
    accessToken: 'token-1',
    itemId: 'item-1',
    mediaSourceId: 'source-1',
  };
  const info: TrickplayInfo = {
    Width: 320,
    Height: 180,
    TileWidth: 10,
    TileHeight: 10,
    ThumbnailCount: 215,
    Interval: 10000,
  };
  const sheetUrl = (sheet: number, width: number) =>
    trickplaySheetUrl(media, sheet, width);

  it('is just the header with no chapters', () => {
    expect(encodeChapterPictures(media, [], info)).toBe('CP1');
  });

  it('uses the server image for a chapter with an image tag', () => {
    const lines = encodeChapterPictures(
      media,
      [
        {name: 'Opening', startSec: 0},
        {name: 'Arrival', startSec: 120, imageTag: 'tag-1'},
      ],
      info,
    ).split('\n');
    expect(lines[0]).toBe('CP1');
    expect(lines[2]).toBe(`U|${chapterImageUrl(media, 1, 'tag-1')}`);
  });

  it('cuts the trickplay tile at the start for a chapter without a tag', () => {
    const lines = encodeChapterPictures(
      media,
      [
        {name: 'Opening', startSec: 0},
        {name: 'Arrival', startSec: 1120},
      ],
      info,
    ).split('\n');
    const tile = trickplayTile(info, 1120, sheetUrl)!;
    expect(lines).toHaveLength(3);
    expect(lines[2]).toBe(
      [
        'T',
        tile.thumbUrl,
        tile.thumbX,
        tile.thumbY,
        tile.thumbW,
        tile.thumbH,
        tile.thumbSheetW,
        tile.thumbSheetH,
      ].join('|'),
    );
    expect(
      lines[1].startsWith(
        `T|${trickplayTile(info, 0, sheetUrl)!.thumbUrl}|0|0|`,
      ),
    ).toBe(true);
  });

  it('sends - for a chapter with neither', () => {
    expect(
      encodeChapterPictures(
        media,
        [
          {name: 'Opening', startSec: 0},
          {name: 'Arrival', startSec: 120, imageTag: 'tag-1'},
        ],
        null,
      ),
    ).toBe(['CP1', '-', `U|${chapterImageUrl(media, 1, 'tag-1')}`].join('\n'));
  });

  it('escapes a bar in a URL, as the options model does', () => {
    const odd = {...media, serverUrl: 'https://server.example/a|b'};
    const lines = encodeChapterPictures(
      odd,
      [{name: 'Opening', startSec: 0, imageTag: 'tag-0'}],
      null,
    ).split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain('server.example/a\\|b/');
    // No bare '|' after the kind, so native reads one field.
    expect(lines[1].slice(2)).not.toMatch(/(^|[^\\])\|/);
  });
});
