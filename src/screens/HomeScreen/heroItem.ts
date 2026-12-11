/**
 * One hero title as the native stage draws it: the art chosen for it, its
 * facts line and its place among the hero's pages.
 */
import {tn} from '../../i18n';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import {formatRuntimeShort} from '../../utils/duration';
import type {StageItemLike} from '@astra/home-native';
import type {HeroArt} from './hero';

const MAX_GENRES = 2;

const lengthOf = (item: JellyfinMediaItem) =>
  item.type === 'Series'
    ? item.childCount
      ? tn('media.seasonCount', item.childCount)
      : undefined
    : formatRuntimeShort(item.runTimeTicks) || undefined;

/** Genres · year · runtime or seasons · rating · ★ score, skipping gaps. */
const factsOf = (item: JellyfinMediaItem) =>
  [
    item.genres?.slice(0, MAX_GENRES).join(', ') || undefined,
    item.productionYear ? String(item.productionYear) : undefined,
    lengthOf(item),
    item.officialRating || undefined,
    typeof item.communityRating === 'number' && item.communityRating > 0
      ? `★ ${item.communityRating.toFixed(1)}`
      : undefined,
  ]
    .filter((part): part is string => !!part)
    .join(' · ');

export const toHeroStageItem = (
  item: JellyfinMediaItem,
  art: HeroArt,
  page: {index: number; count: number},
): StageItemLike => ({
  id: item.id,
  title: item.name,
  ...(item.logoUrl ? {logoUrl: item.logoUrl} : {}),
  facts: factsOf(item),
  ...(item.overview ? {synopsis: item.overview} : {}),
  badges: [],
  spoilerMasked: false,
  ...(art
    ? {
        artKind: art.kind,
        backdropUrl: art.url,
        ...(art.kind === 'posterOnBlur' ? {fillUrl: art.fillUrl} : {}),
      }
    : {}),
  pageIndex: page.index,
  pageCount: page.count,
});
