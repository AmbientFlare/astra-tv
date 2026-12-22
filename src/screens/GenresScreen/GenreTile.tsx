import {cardMetrics} from '../../services/telemetry/cardMetrics';
import React, {useState} from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {
  AstraCardArt,
  AstraPressTarget,
  cardImageUrl,
  type AstraPressTargetRef,
} from '@astra/home-native';
import {tn} from '../../i18n';
import {audioIdleGate} from '../../services/audioIdleGate';
import {colors} from '../../theme';
import type {GenreTileModel} from './genreData';

/** 16:9, five across, at the scale of the redesigned pages. */
export const GENRE_TILE = {width: 150, height: 84} as const;
/** Text size of the name and count, for a TV seen from across a room. */
const LABEL_SIZE = 11;

interface GenreTileProps {
  genre: GenreTileModel;
  preferredFocus: boolean;
  focusRef?: React.Ref<AstraPressTargetRef>;
  onFocus(): void;
  onPress(): void;
}

/**
 * A genre's picture under a dark scrim, its name and title count in the
 * middle. Focus is the cards' white ring, drawn by the native art.
 */
export const GenreTile = React.memo(function GenreTileView({
  genre,
  preferredFocus,
  focusRef,
  onFocus,
  onPress,
}: GenreTileProps) {
  const [focused, setFocused] = useState(false);
  const {width, height} = GENRE_TILE;
  const count =
    genre.count === undefined
      ? undefined
      : tn('genres.titleCount', genre.count);
  return (
    <AstraPressTarget
      ref={focusRef}
      accessibilityRole="button"
      accessibilityLabel={count ? `${genre.name}, ${count}` : genre.name}
      hasTVPreferredFocus={preferredFocus}
      onBlur={() => setFocused(false)}
      onFocus={() => {
        setFocused(true);
        onFocus();
      }}
      onPress={() => {
        if (!audioIdleGate.consumeInput()) {
          onPress();
        }
      }}
      style={{width, height}}
      testID={`genre-tile-${genre.name}`}>
      <AstraCardArt
        {...cardMetrics}
        width={width}
        height={height}
        focused={focused}
        imageUrl={
          genre.pictureUrl
            ? cardImageUrl(genre.pictureUrl, width, height)
            : undefined
        }
        accent={colors.fill.accent}
        placeholderColor={colors.surface.card}
        dim
      />
      <View
        pointerEvents="none"
        style={styles.label}
        testID={`genre-label-${genre.name}`}>
        <Text numberOfLines={2} style={styles.name}>
          {genre.name}
        </Text>
        {count ? (
          <Text numberOfLines={1} style={styles.count}>
            {count}
          </Text>
        ) : null}
      </View>
    </AstraPressTarget>
  );
});

const styles = StyleSheet.create({
  label: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  name: {
    color: colors.text.primary,
    fontSize: LABEL_SIZE,
    fontWeight: '700',
    textAlign: 'center',
  },
  count: {
    color: colors.text.secondary,
    fontSize: LABEL_SIZE,
    marginTop: 2,
    textAlign: 'center',
  },
});
