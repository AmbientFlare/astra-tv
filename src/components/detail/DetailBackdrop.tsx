import React from 'react';
import {StyleSheet, View} from 'react-native';
import {AstraStage} from '@astra/home-native';
import type {StageItemLike} from '@astra/home-native';

const NO_PREFETCH: string[] = [];

interface DetailBackdropProps {
  backdropUrl?: string;
  accent: string;
}

/**
 * The page's backdrop: Home's stage with only its art, so it brings the same
 * darkening at the left and bottom, under the page's own text.
 */
export const DetailBackdrop = ({backdropUrl, accent}: DetailBackdropProps) => {
  if (!backdropUrl) {
    return null;
  }
  const item: StageItemLike = {
    id: backdropUrl,
    title: '',
    badges: [],
    spoilerMasked: false,
    artKind: 'cover',
    backdropUrl,
  };
  return (
    <View pointerEvents="none" style={styles.frame} testID="detail-backdrop">
      <AstraStage
        item={item}
        prefetchUrls={NO_PREFETCH}
        variant="hero"
        accent={accent}
        notice={null}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  frame: {left: 0, position: 'absolute', right: 0, top: 0},
});
