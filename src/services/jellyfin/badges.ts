import type {JellyfinMediaItem, JellyfinMediaStream} from './types';

export type TechBadge =
  | '4K'
  | 'DV'
  | 'HDR10'
  | 'HDR10+'
  | 'HLG'
  | 'Atmos'
  | 'TrueHD'
  | 'DTS-HD';

const RANGE_BADGES: Record<string, TechBadge> = {
  DOVI: 'DV',
  DOVIWithHDR10: 'DV',
  DOVIWithHLG: 'DV',
  DOVIWithSDR: 'DV',
  HDR10: 'HDR10',
  HDR10Plus: 'HDR10+',
  HLG: 'HLG',
};

/** The item's streams, from the item or else its first media source. */
const streamsOf = (item: JellyfinMediaItem): JellyfinMediaStream[] =>
  item.mediaStreams?.length
    ? item.mediaStreams
    : (item.mediaSources?.[0]?.MediaStreams ?? []).map((s) => ({
        codec: s.Codec,
        displayTitle: s.DisplayTitle,
        profile: s.Profile,
        title: s.Title,
        type: s.Type,
        videoRangeType: s.VideoRangeType,
        width: s.Width,
      }));

const mentions = (stream: JellyfinMediaStream, word: RegExp) =>
  [stream.profile, stream.title, stream.displayTitle].some(
    (text) => !!text && word.test(text),
  );

/**
 * The technical badges for a card or the stage, in the order resolution,
 * dynamic range, Atmos, lossless codec.
 */
export const deriveBadges = (item: JellyfinMediaItem): TechBadge[] => {
  const streams = streamsOf(item);
  const video = streams.find((s) => s.type === 'Video');
  const audio = streams.filter((s) => s.type === 'Audio');
  const badges: TechBadge[] = [];

  if ((video?.width ?? 0) >= 3800) {
    badges.push('4K');
  }
  const range = video?.videoRangeType && RANGE_BADGES[video.videoRangeType];
  if (range) {
    badges.push(range);
  }
  if (audio.some((s) => mentions(s, /atmos/i))) {
    badges.push('Atmos');
  }
  if (audio.some((s) => s.codec?.toLowerCase() === 'truehd')) {
    badges.push('TrueHD');
  } else if (
    audio.some(
      (s) => s.codec?.toLowerCase() === 'dts' && mentions(s, /DTS-HD/i),
    )
  ) {
    badges.push('DTS-HD');
  }
  return badges;
};
