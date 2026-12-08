import React from 'react';
import {StyleSheet, View} from 'react-native';
import {colors} from '../../theme';

const STEPS = 8;
const PEAK = 0.75;
/** Share of the screen the left scrim covers, and of the bottom one. */
const LEFT_SHARE = 55;
const BOTTOM_SHARE = 35;

/** Opacity of each step, darkest at the screen's edge and clear at the last. */
export const scrimOpacities = (steps: number = STEPS): number[] =>
  Array.from({length: steps}, (_, i) => (PEAK * (steps - 1 - i)) / (steps - 1));

const OPACITIES = scrimOpacities();

/**
 * Darkening at the left and bottom of the screen, in steps rather than a
 * gradient, so text laid over a backdrop stays readable.
 */
export const EdgeScrim = () => {
  const left = LEFT_SHARE / STEPS;
  const bottom = BOTTOM_SHARE / STEPS;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {OPACITIES.map((opacity, i) => (
        <View
          key={`left-${i}`}
          style={[
            styles.strip,
            styles.leftStrip,
            {
              left: `${i * left}%`,
              width: `${left}%`,
              opacity,
            },
          ]}
          testID={`edge-scrim-left-${i}`}
        />
      ))}
      {OPACITIES.map((opacity, i) => (
        <View
          key={`bottom-${i}`}
          style={[
            styles.strip,
            styles.bottomStrip,
            {
              bottom: `${i * bottom}%`,
              height: `${bottom}%`,
              opacity,
            },
          ]}
          testID={`edge-scrim-bottom-${i}`}
        />
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  strip: {backgroundColor: colors.scrim.dim, position: 'absolute'},
  leftStrip: {bottom: 0, top: 0},
  bottomStrip: {left: 0, right: 0},
});
