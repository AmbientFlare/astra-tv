/**
 * What the details block under a row's selected card says: the title or
 * logo, one facts line, the file badges and two lines of synopsis.
 */
import {t, tn} from '../../i18n';
import type {
  JellyfinMediaItem,
  JellyfinMediaStream,
} from '../../services/jellyfin/types';
import type {SpoilerProtection} from '../../services/storage/appearance';
import {formatRuntimeShort} from '../../utils/duration';

export interface RowDetailsItem {
  title: string;
  logoUrl?: string;
  facts: string;
  badges: string[];
  synopsis?: string;
  a11y: string;
}

const MAX_GENRES = 2;

const pad = (n: number) => String(n).padStart(2, '0');

/** `S02E04`, or nothing when the numbers are missing. */
export const episodeCode = (item: JellyfinMediaItem): string | undefined =>
  item.type === 'Episode' &&
  item.parentIndexNumber != null &&
  item.indexNumber != null
    ? `S${pad(item.parentIndexNumber)}E${pad(item.indexNumber)}`
    : undefined;

/** A Next Up episode the viewer hasn't seen, under spoiler protection. */
export const isSpoilerMasked = (
  item: JellyfinMediaItem,
  ctx: {spoiler: SpoilerProtection; isNextUp: boolean},
): boolean =>
  ctx.spoiler !== 'off' &&
  ctx.isNextUp &&
  item.type === 'Episode' &&
  !item.isPlayed;

const CODECS: Record<string, string> = {
  hevc: 'HEVC',
  h265: 'HEVC',
  h264: 'H.264',
  avc: 'H.264',
  av1: 'AV1',
};

const videoOf = (item: JellyfinMediaItem): JellyfinMediaStream | undefined =>
  item.mediaStreams?.length
    ? item.mediaStreams.find((s) => s.type === 'Video')
    : (() => {
        const stream = item.mediaSources?.[0]?.MediaStreams?.find(
          (s) => s.Type === 'Video',
        );
        return stream
          ? {
              codec: stream.Codec,
              type: stream.Type,
              videoRangeType: stream.VideoRangeType,
              width: stream.Width,
            }
          : undefined;
      })();

/** Resolution, video codec and dynamic range, in that order. */
export const rowBadges = (item: JellyfinMediaItem): string[] => {
  const video = videoOf(item);
  if (!video) {
    return [];
  }
  const width = video.width ?? 0;
  const resolution =
    width >= 3800
      ? '4K'
      : width >= 1900
      ? '1080p'
      : width >= 1260
      ? '720p'
      : undefined;
  const codec = CODECS[video.codec?.toLowerCase() ?? ''];
  const rangeType = video.videoRangeType ?? '';
  const range = rangeType.startsWith('DOVI')
    ? 'DV'
    : /^(HDR|HLG)/.test(rangeType)
    ? 'HDR'
    : undefined;
  return [resolution, codec, range].filter((b): b is string => !!b);
};

const lengthOf = (item: JellyfinMediaItem): string | undefined => {
  if (item.type === 'Series') {
    return item.childCount
      ? tn('media.seasonCount', item.childCount)
      : undefined;
  }
  if (
    item.type === 'Episode' &&
    item.resumePositionTicks &&
    item.runTimeTicks
  ) {
    const left = formatRuntimeShort(
      Math.max(0, item.runTimeTicks - item.resumePositionTicks),
    );
    return left ? t('home.timeLeft', {time: left}) : undefined;
  }
  return formatRuntimeShort(item.runTimeTicks) || undefined;
};

const factsOf = (item: JellyfinMediaItem): string => {
  const isEpisode = item.type === 'Episode';
  return [
    ...(isEpisode
      ? [episodeCode(item)]
      : [
          item.genres?.slice(0, MAX_GENRES).join(', ') || undefined,
          item.productionYear ? String(item.productionYear) : undefined,
        ]),
    lengthOf(item),
    item.officialRating || undefined,
    typeof item.communityRating === 'number' && item.communityRating > 0
      ? `★ ${item.communityRating.toFixed(1)}`
      : undefined,
  ]
    .filter((part): part is string => !!part)
    .join(' · ');
};

export const toRowDetailsItem = (
  item: JellyfinMediaItem,
  ctx: {
    spoiler: SpoilerProtection;
    badges: boolean;
    isNextUp: boolean;
    /** 1-based place in the row. */
    position: number;
    total: number;
  },
): RowDetailsItem => {
  const title = (item.type === 'Episode' && item.seriesName) || item.name;
  const facts = factsOf(item);
  const hideSynopsis =
    isSpoilerMasked(item, ctx) &&
    ctx.spoiler === 'blur_thumbs_and_hide_synopsis';
  const synopsis = hideSynopsis
    ? t('home.spoilerHidden')
    : item.overview || undefined;
  const position = t('home.position', {
    index: ctx.position,
    total: ctx.total,
  });
  return {
    title,
    ...(item.logoUrl ? {logoUrl: item.logoUrl} : {}),
    facts,
    badges: ctx.badges ? rowBadges(item) : [],
    ...(synopsis ? {synopsis} : {}),
    a11y: [title, facts, position].filter(Boolean).join(', '),
  };
};
