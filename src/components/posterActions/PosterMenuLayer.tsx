import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {AstraCardArt, cardImageUrl} from '@astra/home-native';
import {t} from '../../i18n';
import {CARD_SIZES} from '../../screens/HomeScreen/HomeCard';
import {colors} from '../../theme';
import {VersionPicker} from '../versionPicker/VersionPicker';
import {PosterActionMenu} from './PosterActionMenu';
import type {PosterMenuLayerProps} from './usePosterMenu';

interface Props extends PosterMenuLayerProps {
  accent: string;
  /** The card's shape, which picks its art and, unless `size` is given, its size. */
  shape?: keyof typeof CARD_SIZES;
  /** The card's size on screen, when the screen scales its cards. */
  size?: {width: number; height: number};
}

/** The pop-up over a screen: the actions beside the card, or the version picker. */
export const PosterMenuLayer = ({
  accent,
  shape = 'poster',
  size,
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
  const {width, height} = size ?? CARD_SIZES[shape];
  const art =
    shape === 'landscape' ? item.backdropUrl ?? item.imageUrl : item.imageUrl;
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
