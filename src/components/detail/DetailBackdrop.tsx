import React from 'react';
import {StyleSheet, View} from 'react-native';
import {colors} from '../../theme';
import {FocusedBackdrop} from '../FocusedBackdrop';
import {EdgeScrim} from './EdgeScrim';

interface DetailBackdropProps {
  backdropUrl?: string;
}

/**
 * The page's backdrop, sharp and full screen, darkened at the left and
 * bottom under the page's text. Without art it is the plain dark fill.
 */
export const DetailBackdrop = React.memo(function DetailBackdropView({
  backdropUrl,
}: DetailBackdropProps) {
  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, styles.fill]}
      testID="detail-backdrop">
      {backdropUrl ? (
        <>
          <FocusedBackdrop imageUrl={backdropUrl} blurRadius={0} />
          <EdgeScrim />
        </>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  fill: {backgroundColor: colors.surface.screen},
});
