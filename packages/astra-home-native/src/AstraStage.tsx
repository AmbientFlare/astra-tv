import React, {useEffect, useRef} from 'react';
import {AccessibilityInfo} from 'react-native';
import type {StyleProp, ViewStyle} from 'react-native';
import AstraStageNative from './AstraStageSpec';

/** The full-bleed Home hero, or the one-line strip Library and Live TV use. */
export type StageVariant = 'hero' | 'strip';

/** The focused item as the stage shows it; matches the app's StageItem. */
export interface StageItemLike {
  id: string;
  title: string;
  logoUrl?: string;
  subtitle?: string;
  year?: string;
  rating?: string;
  runtime?: string;
  communityRating?: string;
  badges: readonly string[];
  synopsis?: string;
  spoilerMasked: boolean;
  backdropUrl?: string;
  /** How the hero draws `backdropUrl`: filling the frame, or a whole poster. */
  artKind?: 'cover' | 'posterOnBlur';
  /** A small copy of the poster, blurred to fill behind it. */
  fillUrl?: string;
  /** The hero's facts line, already joined. */
  facts?: string;
  /** The hero's page dots: how many, and which one is filled. */
  pageCount?: number;
  pageIndex?: number;
}

/** One notice for the top of the stage; matches the app's NoticeContent. */
export interface StageNoticeLike {
  id: string;
  title: string;
  body?: string;
  imageUrl?: string;
  a11yLabel: string;
}

export interface AstraStageProps {
  item: StageItemLike | null;
  /** Backdrops of nearby cards, fetched ahead so a move shows at once. */
  prefetchUrls: string[];
  variant: StageVariant;
  accent: string;
  notice: StageNoticeLike | null;
  onFullyDrawn?: () => void;
  /** Hero only: extra left room for the text, so it clears the menu. */
  textInset?: number;
  style?: StyleProp<ViewStyle>;
}

/** Full-bleed from the top, about two thirds of the screen: Row 1 fills the
 * rest, and the row after it stays out of sight below. */
export const HERO_HEIGHT = 356;
/** The More Info pill's distance from the hero's bottom edge; the native text
 * block ends 14 dp above the 40 dp pill. */
export const HERO_PILL_BOTTOM = 24;

const HEIGHTS: Record<StageVariant, number> = {
  hero: HERO_HEIGHT,
  strip: 40,
};

/**
 * The stage's height in dp for a variant. With a notice band of
 * `noticeHeight` at the top, the hero's own frame is what is left below it.
 */
export const stageHeight = (
  variant: StageVariant,
  noticeHeight: number = 0,
): number =>
  variant === 'hero' ? HEIGHTS.hero - noticeHeight : HEIGHTS[variant];

/** Asks the server for a backdrop sized for the stage. */
export const stageImageUrl = (base: string): string =>
  `${base}${base.includes('?') ? '&' : '?'}maxWidth=1280&quality=80`;

const joinParts = (parts: (string | undefined)[]) =>
  parts.filter((p): p is string => !!p).join(' · ');

const flatten = (item: StageItemLike | null) => ({
  hasItem: !!item,
  title: item?.title ?? '',
  logoUrl: item?.logoUrl ?? '',
  stripLine: item ? joinParts([item.title, item.year, item.runtime]) : '',
  badges: item ? item.badges.join('|') : '',
  synopsis: item?.synopsis ?? '',
  backdropUrl: item?.backdropUrl ? stageImageUrl(item.backdropUrl) : '',
  artKind: item?.artKind ?? '',
  // Already sized small; the backdrop size would only make it bigger.
  fillUrl: item?.fillUrl ?? '',
  factsLine: item?.facts ?? '',
  pageCount: item?.pageCount ?? 0,
  pageIndex: item?.pageIndex ?? 0,
});

const noticeProps = (notice: StageNoticeLike | null) =>
  notice
    ? {
        noticeId: notice.id,
        noticeTitle: notice.title,
        noticeBody: notice.body ?? '',
        noticeImageUrl: notice.imageUrl ?? '',
      }
    : {};

/**
 * Zone 1 of Home, drawn natively: the crossfading backdrop, its scrim, the
 * metadata block and the notice layer. It never takes focus. VoiceView can
 * read the focused item's details from its label; it is not a live region,
 * because each card already announces itself on focus.
 */
const AstraStageBase = ({
  item,
  prefetchUrls,
  variant,
  accent,
  notice,
  onFullyDrawn,
  textInset,
  style,
}: AstraStageProps) => {
  const announced = useRef<string | null>(null);
  useEffect(() => {
    if (notice && announced.current !== notice.id) {
      announced.current = notice.id;
      AccessibilityInfo.announceForAccessibility(notice.a11yLabel);
    }
  }, [notice]);

  const flat = flatten(item);
  // VoiceView reads the item's details, though the stage no longer draws the
  // subtitle or the year, rating, runtime and score line itself.
  const label = item
    ? joinParts([
        item.title,
        item.subtitle,
        joinParts([
          item.year,
          item.rating,
          item.runtime,
          item.communityRating ? `★ ${item.communityRating}` : undefined,
        ]),
        item.facts,
        item.synopsis,
      ])
    : '';
  return (
    <AstraStageNative
      {...flat}
      {...noticeProps(notice)}
      {...(onFullyDrawn ? {onFullyDrawn: () => onFullyDrawn()} : {})}
      prefetchUrls={prefetchUrls.map(stageImageUrl).join('|')}
      variant={variant}
      accent={accent}
      textInset={textInset ?? 0}
      focusable={false}
      accessible={!!label}
      accessibilityLabel={label}
      style={[style, {height: stageHeight(variant)}]}
    />
  );
};

export const AstraStage = React.memo(AstraStageBase);
