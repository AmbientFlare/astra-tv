import {t} from '../../i18n';
import {deriveBadges, TechBadge} from '../../services/jellyfin/badges';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import type {SpoilerProtection} from '../../services/storage/appearance';
import {formatRuntimeShort} from '../../utils/duration';

/** What the stage shows for the focused card. */
export interface StageItem {
  id: string;
  title: string;
  logoUrl?: string;
  subtitle?: string;
  year?: string;
  rating?: string;
  runtime?: string;
  communityRating?: string;
  badges: TechBadge[];
  synopsis?: string;
  spoilerMasked: boolean;
  backdropUrl?: string;
}

const pad = (n: number) => String(n).padStart(2, '0');

const episodeSubtitle = (item: JellyfinMediaItem) => {
  const parts = [
    item.parentIndexNumber != null ? `S${pad(item.parentIndexNumber)}` : '',
    item.indexNumber != null ? `E${pad(item.indexNumber)}` : '',
  ].filter(Boolean);
  const code = parts.join(' • ');
  return code ? `${code} — ${item.name}` : item.name;
};

/** Drops empty values so no field reads "undefined" or "". */
const text = (value?: string | null) => (value ? value : undefined);

export const toStageItem = (
  item: JellyfinMediaItem,
  opts: {spoiler: SpoilerProtection; badges: boolean; isNextUp: boolean},
): StageItem => {
  const isEpisode = item.type === 'Episode';
  const masked =
    opts.spoiler !== 'off' && opts.isNextUp && isEpisode && !item.isPlayed;
  const hideSynopsis =
    masked && opts.spoiler === 'blur_thumbs_and_hide_synopsis';

  return {
    id: item.id,
    title: (isEpisode && item.seriesName) || item.name,
    logoUrl: text(item.logoUrl),
    subtitle: isEpisode ? episodeSubtitle(item) : undefined,
    year: item.productionYear ? String(item.productionYear) : undefined,
    rating: text(item.officialRating),
    runtime: text(formatRuntimeShort(item.runTimeTicks)),
    communityRating:
      typeof item.communityRating === 'number' && item.communityRating > 0
        ? item.communityRating.toFixed(1)
        : undefined,
    badges: opts.badges ? deriveBadges(item) : [],
    synopsis: hideSynopsis ? t('home.spoilerHidden') : text(item.overview),
    spoilerMasked: masked,
    backdropUrl: text(
      masked
        ? item.seriesBackdropUrl ?? item.backdropUrl
        : item.backdropUrl ?? item.seriesBackdropUrl,
    ),
  };
};
