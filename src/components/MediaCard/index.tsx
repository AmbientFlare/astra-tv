import React from 'react';
import {Image, StyleSheet, Text, View} from 'react-native';
import {FocusableItem} from '../FocusableItem';
import {isLiveItem} from '../../services/jellyfin/liveTv';
import {t} from '../../i18n';
import {colors} from '../../theme';

interface MediaCardProps {
  imageUrl?: string;
  title: string;
  subtitle?: string;
  hasTVPreferredFocus?: boolean;
  focusRef?: React.Ref<any>;
  imageScale?: number;
  onFocus?: () => void;
  onPress?: () => void;
  badgeText?: string;
  /** How far through the title the viewer is, 0 to 1. Drawn when above 0. */
  progress?: number;
}

export const formatUnplayedBadge = (count?: number) =>
  count && count > 0 ? (count > 99 ? '99+' : String(count)) : undefined;

/**
 * A card's label for a channel plugin's items, whose API type names
 * (Video, ChannelFolderItem) mean nothing on screen. Undefined for the rest.
 */
export const channelItemLabel = (item: {type: string; tags?: string[]}) =>
  isLiveItem(item)
    ? t('liveTv.live')
    : item.type === 'ChannelFolderItem'
    ? t('library.folder')
    : undefined;

export const MediaCard = ({
  focusRef,
  hasTVPreferredFocus,
  badgeText,
  imageUrl,
  imageScale = 1,
  onFocus,
  onPress,
  progress,
  subtitle,
  title,
}: MediaCardProps) => (
  <FocusableItem
    accessibilityLabel={title}
    focusRef={focusRef}
    focus="card"
    hasTVPreferredFocus={hasTVPreferredFocus}
    onFocus={onFocus}
    onPress={onPress}
    style={[
      styles.card,
      {
        width: Math.round(124 * imageScale),
        height: Math.round(206 * imageScale),
      },
    ]}
    testID={`media-card-${title}`}>
    {imageUrl ? (
      <Image
        resizeMode="cover"
        source={{uri: imageUrl}}
        style={[styles.image, {height: Math.round(165 * imageScale)}]}
      />
    ) : (
      <View
        style={[
          styles.imagePlaceholder,
          {height: Math.round(165 * imageScale)},
        ]}>
        <Text numberOfLines={10} style={styles.placeholderText}>
          {title}
        </Text>
      </View>
    )}
    {badgeText ? (
      <View style={styles.badge} testID={`media-card-badge-${title}`}>
        <Text style={styles.badgeText}>{badgeText}</Text>
      </View>
    ) : null}
    {progress && progress > 0 ? (
      <View
        style={[styles.progressTrack, {top: Math.round(165 * imageScale) - 3}]}
        testID={`media-card-progress-${title}`}>
        <View
          style={[
            styles.progressFill,
            {width: `${Math.min(100, Math.round(progress * 100))}%`},
          ]}
        />
      </View>
    ) : null}
    <View style={styles.caption}>
      <Text numberOfLines={2} style={styles.title}>
        {title}
      </Text>
      {subtitle ? (
        <Text numberOfLines={1} style={styles.subtitle}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  </FocusableItem>
);

const styles = StyleSheet.create({
  card: {
    width: 124,
    height: 206,
    borderRadius: 4,
    backgroundColor: colors.surface.control,
    overflow: 'hidden',
  },
  badge: {
    alignItems: 'center',
    backgroundColor: colors.fill.badge,
    height: 25,
    justifyContent: 'center',
    left: 0,
    position: 'absolute',
    top: 0,
    width: 25,
  },
  // Lies along the bottom edge of the poster.
  progressTrack: {
    backgroundColor: colors.fill.trackOnArt,
    height: 3,
    left: 0,
    position: 'absolute',
    right: 0,
  },
  progressFill: {backgroundColor: colors.fill.accent, height: '100%'},
  badgeText: {color: colors.text.primary, fontSize: 9, fontWeight: '800'},
  image: {
    width: '100%',
    height: 165,
    backgroundColor: colors.surface.card,
  },
  imagePlaceholder: {
    width: '100%',
    height: 165,
    backgroundColor: colors.surface.card,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 9,
  },
  placeholderText: {
    // A card with no artwork has the whole poster area free, so a long name
    // (a release filename, say) is shown in full rather than clipped to the
    // two lines that suit a title sitting under a poster.
    color: colors.text.muted,
    fontSize: 9,
    fontWeight: '700',
    lineHeight: 12,
    textAlign: 'center',
  },
  caption: {
    height: 41,
    justifyContent: 'center',
    paddingHorizontal: 7,
  },
  // Two title lines and the subtitle fill the caption; set line heights so
  // they fit inside it rather than running into the card's bottom edge.
  title: {
    color: colors.text.primary,
    fontSize: 11,
    fontWeight: '700',
    lineHeight: 13,
  },
  subtitle: {
    color: colors.text.secondary,
    fontSize: 9,
    lineHeight: 11,
    marginTop: 1,
  },
});
