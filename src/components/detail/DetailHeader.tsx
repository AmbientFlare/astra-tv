import React from 'react';
import {Image, StyleSheet, Text, View} from 'react-native';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import {colors} from '../../theme';

const LOGO_SIZES = {
  large: {width: 520, height: 160},
  small: {width: 260, height: 80},
} as const;

interface DetailHeaderProps {
  item: Pick<
    JellyfinMediaItem,
    'name' | 'logoUrl' | 'communityRating' | 'genres' | 'overview'
  >;
  logoSize?: keyof typeof LOGO_SIZES;
  /** Year, runtime, rating and the like, shown in one line after the star. */
  infoParts: string[];
  badges: string[];
  /** How many lines of the overview to show. */
  overviewLines: number;
  tagline?: string;
  /** Drawn between the logo and the info line, e.g. an episode's name. */
  heading?: React.ReactNode;
}

/** The title or logo, the facts about it and its overview. */
export const DetailHeader = ({
  item,
  logoSize = 'large',
  infoParts,
  badges,
  overviewLines,
  tagline,
  heading,
}: DetailHeaderProps) => {
  const rating =
    typeof item.communityRating === 'number' && item.communityRating > 0
      ? item.communityRating.toFixed(1)
      : undefined;
  const genres = item.genres?.join(' · ');
  return (
    <View style={styles.block} testID="detail-header">
      {item.logoUrl ? (
        <Image
          accessibilityLabel={item.name}
          resizeMode="contain"
          source={{uri: item.logoUrl}}
          style={[styles.logo, LOGO_SIZES[logoSize]]}
          testID="detail-logo"
        />
      ) : (
        <Text numberOfLines={2} style={styles.title} testID="detail-title">
          {item.name}
        </Text>
      )}
      {heading}
      <View style={styles.info}>
        {rating ? (
          <Text style={styles.rating} testID="detail-rating">
            {'★ '}
            {rating}
          </Text>
        ) : null}
        {infoParts.length ? (
          <Text style={styles.infoText}>{infoParts.join(' · ')}</Text>
        ) : null}
      </View>
      {genres ? (
        <Text numberOfLines={1} style={styles.infoText}>
          {genres}
        </Text>
      ) : null}
      {badges.length ? (
        <View style={styles.badges}>
          {badges.map((badge) => (
            <Text key={badge} style={styles.badge}>
              {badge}
            </Text>
          ))}
        </View>
      ) : null}
      {tagline ? (
        <Text numberOfLines={2} style={styles.tagline} testID="detail-tagline">
          {tagline}
        </Text>
      ) : null}
      {item.overview ? (
        <Text
          numberOfLines={overviewLines}
          style={styles.overview}
          testID="detail-overview">
          {item.overview}
        </Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  block: {gap: 12, maxWidth: 900},
  logo: {alignSelf: 'flex-start'},
  title: {color: colors.text.primary, fontSize: 56, fontWeight: '700'},
  info: {alignItems: 'center', flexDirection: 'row', gap: 12},
  rating: {color: colors.text.star, fontSize: 20, fontWeight: '700'},
  infoText: {color: colors.text.secondary, fontSize: 20},
  badges: {flexDirection: 'row', gap: 8},
  badge: {
    borderColor: colors.border.hairline,
    borderRadius: 4,
    borderWidth: 1,
    color: colors.text.body,
    fontSize: 16,
    fontWeight: '600',
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  tagline: {color: colors.text.body, fontSize: 20, fontStyle: 'italic'},
  overview: {color: colors.text.body, fontSize: 20, lineHeight: 28},
});
