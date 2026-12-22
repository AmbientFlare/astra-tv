import {
  channelItemLabel,
  formatUnplayedBadge,
} from '../../components/MediaCard';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import {CARD_SIZES} from '../HomeScreen/HomeCard';
import type {LibraryView} from './libraryQuery';

/** Columns across the grid for each view. */
export const GRID_COLUMNS: Record<LibraryView, number> = {
  posters: 6,
  backdrops: 4,
};

export interface LibraryCardProps {
  title: string;
  subtitle?: string;
  imageUrl?: string;
  shape: 'poster' | 'landscape';
  /** Unplayed episodes of a show, or a check mark once it is watched. */
  countPill?: string;
}

/** What a grid card shows for an item. */
export const libraryCard = (
  item: JellyfinMediaItem,
  view: LibraryView,
): LibraryCardProps => ({
  title: item.name,
  subtitle: item.productionYear
    ? String(item.productionYear)
    : channelItemLabel(item),
  imageUrl:
    view === 'posters' ? item.imageUrl : item.backdropUrl ?? item.imageUrl,
  shape: view === 'posters' ? 'poster' : 'landscape',
  countPill:
    (item.type === 'Series'
      ? formatUnplayedBadge(item.unplayedItemCount)
      : undefined) ?? (item.isPlayed ? '✓' : undefined),
});

/**
 * The art's size in the pop-up's copy of a card, from the width the card was
 * measured at. Undefined when it was not measured.
 */
export const menuCardSize = (view: LibraryView, measuredWidth: number) => {
  if (!measuredWidth) {
    return undefined;
  }
  const {width, height} =
    CARD_SIZES[view === 'posters' ? 'poster' : 'landscape'];
  return {
    width: measuredWidth,
    height: Math.round((measuredWidth * height) / width),
  };
};
