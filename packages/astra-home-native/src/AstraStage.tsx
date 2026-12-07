import React, {useEffect, useRef} from 'react';
import {AccessibilityInfo} from 'react-native';
import type {StyleProp, ViewStyle} from 'react-native';
import AstraStageNative from './AstraStageSpec';

export type StageVariant = 'dynamic' | 'compact' | 'featured' | 'strip';
export type StageHeaderStyle = 'dynamic_stage' | 'compact' | 'featured_hero';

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
  /** The compact bar's clock, already formatted. */
  clockText?: string;
  onFullyDrawn?: () => void;
  style?: StyleProp<ViewStyle>;
}

const HEIGHTS: Record<StageVariant, number> = {
  dynamic: 243,
  featured: 324,
  compact: 32,
  strip: 40,
};

/** The stage's height in dp for a variant. */
export const stageHeight = (variant: StageVariant): number => HEIGHTS[variant];

/** The stage variant Home uses for the chosen header style. */
export const variantForHeader = (style: StageHeaderStyle): StageVariant =>
  style === 'featured_hero'
    ? 'featured'
    : style === 'compact'
    ? 'compact'
    : 'dynamic';

/** Asks the server for a backdrop sized for the stage. */
export const stageImageUrl = (base: string): string =>
  `${base}${base.includes('?') ? '&' : '?'}maxWidth=1280&quality=80`;

const joinParts = (parts: (string | undefined)[]) =>
  parts.filter((p): p is string => !!p).join(' · ');

const flatten = (item: StageItemLike | null) => ({
  hasItem: !!item,
  title: item?.title ?? '',
  logoUrl: item?.logoUrl ?? '',
  subtitle: item?.subtitle ?? '',
  metaLine: item
    ? joinParts([
        item.year,
        item.rating,
        item.runtime,
        item.communityRating ? `★ ${item.communityRating}` : undefined,
      ])
    : '',
  stripLine: item ? joinParts([item.title, item.year, item.runtime]) : '',
  badges: item ? item.badges.join('|') : '',
  synopsis: item?.synopsis ?? '',
  backdropUrl: item?.backdropUrl ? stageImageUrl(item.backdropUrl) : '',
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
  clockText,
  onFullyDrawn,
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
  const label = joinParts([
    flat.title,
    flat.subtitle,
    flat.metaLine,
    flat.synopsis,
  ]);
  return (
    <AstraStageNative
      {...flat}
      {...noticeProps(notice)}
      {...(onFullyDrawn ? {onFullyDrawn: () => onFullyDrawn()} : {})}
      prefetchUrls={prefetchUrls.map(stageImageUrl).join('|')}
      variant={variant}
      accent={accent}
      clockText={clockText ?? ''}
      focusable={false}
      accessible={!!label}
      accessibilityLabel={label}
      style={[style, {height: stageHeight(variant)}]}
    />
  );
};

export const AstraStage = React.memo(AstraStageBase);
