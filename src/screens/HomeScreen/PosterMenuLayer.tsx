import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {AstraCardArt, cardImageUrl} from '@astra/home-native';
import {PosterActionMenu} from '../../components/posterActions/PosterActionMenu';
import {VersionPicker} from '../../components/versionPicker/VersionPicker';
import {t} from '../../i18n';
import {colors} from '../../theme';
import {CARD_SIZES} from './HomeCard';
import type {PosterMenuLayerProps} from './usePosterMenu';

interface Props extends PosterMenuLayerProps {
  accent: string;
}

/** The pop-up over Home: the actions beside the card, or the version picker. */
export const PosterMenuLayer = ({
  accent,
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
  const {anchor, item, shape} = menu;
  const {width, height} = CARD_SIZES[shape];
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
