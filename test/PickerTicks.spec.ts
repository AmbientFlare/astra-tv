import {
  audioOptions,
  subtitleOptions,
  SUBTITLES_OFF,
} from '../src/components/versionPicker/tracks';
import {versionOptions} from '../src/components/versionPicker/versions';
import type {
  JellyfinMediaItem,
  JellyfinMediaSource,
} from '../src/services/jellyfin/types';

const source: JellyfinMediaSource = {
  Id: 's1',
  MediaStreams: [
    {Type: 'Audio', Index: 1, DisplayTitle: 'Invented A'},
    {Type: 'Audio', Index: 2, DisplayTitle: 'Invented B', IsDefault: true},
    {Type: 'Subtitle', Index: 3, DisplayTitle: 'Invented C'},
    {Type: 'Subtitle', Index: 4, DisplayTitle: 'Invented D'},
  ],
} as JellyfinMediaSource;

const ticked = (rows: {id: string; selected?: boolean}[]) =>
  rows.filter((row) => row.selected).map((row) => row.id);

describe('the row each picker opens on', () => {
  it('audio: the chosen stream, else the default', () => {
    expect(ticked(audioOptions(source, 1))).toEqual(['1']);
    expect(ticked(audioOptions(source, undefined))).toEqual(['2']);
  });

  it('subtitles: the chosen stream, Off when off, nothing with no choice', () => {
    expect(ticked(subtitleOptions(source, 4))).toEqual(['4']);
    expect(ticked(subtitleOptions(source, SUBTITLES_OFF))).toEqual([
      String(SUBTITLES_OFF),
    ]);
    expect(ticked(subtitleOptions(source, undefined))).toEqual([]);
  });

  it('versions: the source being played, when one is known', () => {
    const item = {
      id: 'm1',
      mediaSources: [
        {Id: 'a', Name: 'Invented One'},
        {Id: 'b', Name: 'Invented Two'},
      ],
    } as unknown as JellyfinMediaItem;
    expect(ticked(versionOptions(item, 'b'))).toEqual(['b']);
    expect(ticked(versionOptions(item))).toEqual([]);
  });
});
