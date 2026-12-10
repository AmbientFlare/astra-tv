import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {AstraCardArt, cardImageUrl} from '@astra/home-native';
import {t} from '../../i18n';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import {CARD_SIZES} from '../../screens/HomeScreen/HomeCard';
import {colors} from '../../theme';
import {VersionPicker} from '../versionPicker/VersionPicker';
import {PosterActionMenu} from './PosterActionMenu';
import type {PosterMenuLayerProps} from './usePosterMenu';

interface Props extends PosterMenuLayerProps {
  accent: string;
  /** The card's shape: picks its art, and its size when nothing else does. */
  shape?: keyof typeof CARD_SIZES;
  /** The card's size on screen, when the screen scales its cards. */
  size?: {width: number; height: number};
  /** The picture the held card shows, when the screen draws its own. */
  artFor?(item: JellyfinMediaItem): string | undefined;
}

/** The pop-up over a screen: the actions beside the card, or the version picker. */
export const PosterMenuLayer = ({
  accent,
  shape = 'poster',
  size,
  artFor,
  actions,
  failed,
  menu,
  onClose,
  onClosePicker,
  onPick,
  onSelect,
  options,
  picker,
}: Props) => {
  if (picker) {
    return (
      <VersionPicker
        title={t('version.pickerTitle')}
        options={options}
        onPick={onPick}
        onClose={onClosePicker}
      />
    );
  }
  if (!menu) {
    return null;
  }
  const {anchor, item} = menu;
  // Without a size from the screen, the card is drawn as it was measured:
  // a Home row widens its focused item to 16:9.
  const measured =
    anchor.width > 0 && anchor.height > 0
      ? {width: anchor.width, height: anchor.height}
      : undefined;
  const {width, height} = size ?? measured ?? CARD_SIZES[shape];
  const wide =
    shape === 'landscape' ||
    (!size && measured !== undefined && measured.width > measured.height);
  const art =
    artFor?.(item) ??
    (wide ? item.backdropUrl ?? item.thumbUrl ?? item.imageUrl : item.imageUrl);
  return (
    <View style={styles.layer} pointerEvents="box-none">
      <PosterActionMenu
        actions={actions}
        anchor={anchor}
        onSelect={onSelect}
        onClose={onClose}
      />
      {/* The card again, above the scrim. */}
      <View
        pointerEvents="none"
        style={[styles.card, {left: anchor.x, top: anchor.y}]}
        testID="poster-menu-card">
        <AstraCardArt
          width={width}
          height={height}
          focused
          accent={accent}
          imageUrl={art ? cardImageUrl(art, width, height) : undefined}
          placeholderColor={colors.surface.card}
        />
      </View>
      {failed ? (
        <Text style={styles.failed} testID="poster-menu-failed">
          {t('poster.failed')}
        </Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  layer: StyleSheet.absoluteFillObject,
  card: {position: 'absolute'},
  failed: {
    bottom: 24,
    color: colors.text.primary,
    fontSize: 16,
    left: 24,
    position: 'absolute',
  },
});
