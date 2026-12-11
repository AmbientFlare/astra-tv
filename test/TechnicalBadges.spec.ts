import {deriveBadges} from '../src/services/jellyfin/badges';
import type {
  JellyfinMediaItem,
  JellyfinMediaStream,
} from '../src/services/jellyfin/types';

const withStreams = (streams: JellyfinMediaStream[]): JellyfinMediaItem => ({
  id: 'x',
  name: 'x',
  type: 'Movie',
  mediaStreams: streams,
});
const video = (over: Partial<JellyfinMediaStream>) => ({
  type: 'Video',
  ...over,
});
const audio = (over: Partial<JellyfinMediaStream>) => ({
  type: 'Audio',
  ...over,
});

describe('deriveBadges', () => {
  it('marks 4K from 3800 wide', () => {
    expect(deriveBadges(withStreams([video({width: 3840})]))).toEqual(['4K']);
    expect(deriveBadges(withStreams([video({width: 3799})]))).toEqual([]);
  });

  it.each([
    ['DOVI', 'DV'],
    ['DOVIWithHDR10', 'DV'],
    ['HDR10', 'HDR10'],
    ['HDR10Plus', 'HDR10+'],
    ['HLG', 'HLG'],
  ])('maps range %s to %s', (range, badge) => {
    expect(deriveBadges(withStreams([video({videoRangeType: range})]))).toEqual(
      [badge],
    );
  });

  it('finds Atmos in the profile or the title', () => {
    expect(
      deriveBadges(
        withStreams([
          audio({codec: 'eac3', profile: 'Dolby Digital Plus + Dolby Atmos'}),
        ]),
      ),
    ).toEqual(['Atmos']);
    expect(
      deriveBadges(
        withStreams([audio({codec: 'eac3', title: 'English Atmos'})]),
      ),
    ).toEqual(['Atmos']);
  });

  it('marks lossless codecs', () => {
    expect(deriveBadges(withStreams([audio({codec: 'truehd'})]))).toEqual([
      'TrueHD',
    ]);
    expect(
      deriveBadges(withStreams([audio({codec: 'dts', profile: 'DTS-HD MA'})])),
    ).toEqual(['DTS-HD']);
    expect(deriveBadges(withStreams([audio({codec: 'dts'})]))).toEqual([]);
  });

  it('orders resolution, range, Atmos, codec', () => {
    expect(
      deriveBadges(
        withStreams([
          audio({codec: 'truehd', profile: 'Dolby TrueHD + Dolby Atmos'}),
          video({width: 3840, videoRangeType: 'DOVI'}),
        ]),
      ),
    ).toEqual(['4K', 'DV', 'Atmos', 'TrueHD']);
  });

  it('falls back to the first media source streams', () => {
    expect(
      deriveBadges({
        id: 'x',
        name: 'x',
        type: 'Movie',
        mediaSources: [{MediaStreams: [{Type: 'Video', Width: 3840}]}],
      }),
    ).toEqual(['4K']);
  });

  it('is empty with no streams', () => {
    expect(deriveBadges({id: 'x', name: 'x', type: 'Movie'})).toEqual([]);
  });
});
