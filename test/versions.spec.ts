import {
  hasVersions,
  versionOptions,
} from '../src/components/versionPicker/versions';
import type {
  JellyfinMediaItem,
  JellyfinMediaSource,
} from '../src/services/jellyfin/types';

const src = (
  id: string,
  name: string,
  width: number,
  range: string,
  audio: string,
  bytes: number,
): JellyfinMediaSource => ({
  Id: id,
  Name: name,
  Size: bytes,
  MediaStreams: [
    {Type: 'Video', Width: width, VideoRangeType: range},
    {Type: 'Audio', DisplayTitle: audio},
  ],
});

const movie = (sources: JellyfinMediaSource[]) =>
  ({
    id: 'm1',
    title: 'Invented Title',
    mediaSources: sources,
  } as unknown as JellyfinMediaItem);

describe('version options', () => {
  it('lists one option per media source in server order', () => {
    const item = movie([
      src('a', 'Invented Cut', 3840, 'HDR10', 'TrueHD 7.1', 60e9),
      src('b', 'Invented Broadcast', 1920, 'SDR', 'AAC 2.0', 4e9),
    ]);
    expect(versionOptions(item)).toEqual([
      {
        id: 'a',
        name: 'Invented Cut',
        detail: '4K · HDR10 · TrueHD 7.1 · 55.9 GB',
        selected: false,
      },
      {
        id: 'b',
        name: 'Invented Broadcast',
        detail: '1080p · AAC 2.0 · 3.7 GB',
        selected: false,
      },
    ]);
    expect(hasVersions(item)).toBe(true);
  });

  it('names an unnamed source by position and skips sources without an id', () => {
    expect(
      versionOptions(movie([{Id: 'a'}, {}, {Id: 'c'}])).map((o) => o.name),
    ).toEqual(['Version 1', 'Version 2']);
  });

  it('uses length when size is unknown', () => {
    expect(
      versionOptions(movie([{Id: 'a', RunTimeTicks: 72e9}]))[0].detail,
    ).toBe('2h');
  });

  it('reports no versions for one source or none', () => {
    expect(hasVersions(movie([{Id: 'a'}]))).toBe(false);
    expect(hasVersions(movie([]))).toBe(false);
  });
});
