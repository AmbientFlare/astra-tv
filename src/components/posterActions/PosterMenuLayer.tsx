import {cardMetrics} from '../../services/telemetry/cardMetrics';
import React, {useCallback, useEffect, useRef, useState} from 'react';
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
export const PosterMenuLayer = (props: Props) => {
  const {menu} = props;
  // The held card is measured in window terms; this layer starts where its
  // screen does, which on a page beside the menu rail is not the window's
  // edge. The probe finds that start so the pop-up lands on its card.
  const probe = useRef<View>(null);
  const [origin, setOrigin] = useState({x: 0, y: 0});
  const measureOrigin = useCallback(() => {
    probe.current?.measureInWindow?.((x, y) => {
      if (Number.isFinite(x) && Number.isFinite(y)) {
        setOrigin((was) => (was.x === x && was.y === y ? was : {x, y}));
      }
    });
  }, []);
  useEffect(() => {
    if (menu) {
      measureOrigin();
    }
  }, [menu, measureOrigin]);
  const probeView = (
    <View
      ref={probe}
      onLayout={measureOrigin}
      pointerEvents="none"
      style={styles.layer}
      testID="poster-menu-origin"
    />
  );
  return (
    <>
      {probeView}
      <LayerContent {...props} origin={origin} />
    </>
  );
};

const LayerContent = ({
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
  origin,
}: Props & {origin: {x: number; y: number}}) => {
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
        origin={origin}
        onSelect={onSelect}
        onClose={onClose}
      />
      {/* The card again, above the scrim. */}
      <View
        pointerEvents="none"
        style={[
          styles.card,
          {left: anchor.x - origin.x, top: anchor.y - origin.y},
        ]}
        testID="poster-menu-card">
        <AstraCardArt
          {...cardMetrics}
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
