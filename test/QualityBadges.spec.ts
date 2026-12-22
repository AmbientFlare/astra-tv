import {qualityBadges} from '../src/components/detail/qualityBadges';
import type {JellyfinMediaItem} from '../src/services/jellyfin/types';

const withStreams = (
  streams: NonNullable<
    NonNullable<JellyfinMediaItem['mediaSources']>[number]['MediaStreams']
  >,
) => ({mediaSources: [{Id: 's1', MediaStreams: streams}]});

describe('qualityBadges', () => {
  it('reports 4K, HDR10, Atmos and CC', () => {
    expect(
      qualityBadges(
        withStreams([
          {Type: 'Video', Width: 3840, VideoRangeType: 'HDR10'},
          {
            Type: 'Audio',
            Channels: 8,
            DisplayTitle: 'English Dolby TrueHD + Dolby Atmos',
          },
          {Type: 'Subtitle'},
        ]),
      ),
    ).toEqual(['4K', 'HDR10', 'Atmos', 'CC']);
  });

  it('reports HD and 5.1 for 1080p SDR', () => {
    expect(
      qualityBadges(
        withStreams([
          {Type: 'Video', Width: 1920, VideoRangeType: 'SDR'},
          {Type: 'Audio', Channels: 6},
        ]),
      ),
    ).toEqual(['HD', '5.1']);
  });

  it('maps the other range types and Atmos from the profile', () => {
    const range = (VideoRangeType: string) =>
      qualityBadges(
        withStreams([{Type: 'Video', Width: 3840, VideoRangeType}]),
      );
    expect(range('HDR10Plus')).toEqual(['4K', 'HDR10+']);
    expect(range('DOVI')).toEqual(['4K', 'Dolby Vision']);
    expect(range('HLG')).toEqual(['4K', 'HLG']);
    expect(
      qualityBadges(
        withStreams([{Type: 'Audio', Channels: 8, Profile: 'Dolby Atmos'}]),
      ),
    ).toEqual(['Atmos']);
  });

  it('uses 7.1 for eight channels and the best track', () => {
    expect(
      qualityBadges(
        withStreams([
          {Type: 'Audio', Channels: 2},
          {Type: 'Audio', Channels: 8},
        ]),
      ),
    ).toEqual(['7.1']);
  });

  it('is empty with no media sources', () => {
    expect(qualityBadges({})).toEqual([]);
    expect(qualityBadges({mediaSources: []})).toEqual([]);
  });
});
