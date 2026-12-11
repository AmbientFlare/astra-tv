import type {JellyfinMediaItem} from '../../services/jellyfin/types';

const RANGE_BADGES: Record<string, string> = {
  HDR10: 'HDR10',
  HDR10Plus: 'HDR10+',
  DOVI: 'Dolby Vision',
  DOVIWithHDR10: 'Dolby Vision',
  DOVIWithHDR10Plus: 'Dolby Vision',
  DOVIWithHLG: 'Dolby Vision',
  DOVIWithSDR: 'Dolby Vision',
  HLG: 'HLG',
};

/**
 * Badges for the first (default) media source: resolution, HDR format, audio
 * and subtitles, in that order.
 */
export const qualityBadges = (
  item: Pick<JellyfinMediaItem, 'mediaSources'>,
): string[] => {
  const streams = item.mediaSources?.[0]?.MediaStreams ?? [];
  const video = streams.find((stream) => stream.Type === 'Video');
  const audio = streams.filter((stream) => stream.Type === 'Audio');
  const badges: string[] = [];

  const width = video?.Width ?? 0;
  if (width >= 3800) {
    badges.push('4K');
  } else if (width >= 1200) {
    badges.push('HD');
  }

  const range = video?.VideoRangeType
    ? RANGE_BADGES[video.VideoRangeType]
    : undefined;
  if (range) {
    badges.push(range);
  }

  const atmos = audio.some(
    (stream) =>
      /atmos/i.test(stream.DisplayTitle ?? '') ||
      /atmos/i.test(stream.Profile ?? ''),
  );
  if (atmos) {
    badges.push('Atmos');
  } else {
    const channels = Math.max(
      0,
      ...audio.map((stream) => stream.Channels ?? 0),
    );
    if (channels >= 8) {
      badges.push('7.1');
    } else if (channels >= 6) {
      badges.push('5.1');
    }
  }

  if (streams.some((stream) => stream.Type === 'Subtitle')) {
    badges.push('CC');
  }
  return badges;
};
