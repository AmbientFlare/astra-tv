import React from 'react';
import {StyleSheet, View} from 'react-native';
import {colors} from '../../theme';

const STEPS = 8;
const PEAK = 0.8;
/** Dimming over the whole backdrop, under the edge steps. */
const BASE = 0.35;
/** Share of the screen the left scrim covers, and of the bottom one. */
const LEFT_SHARE = 55;
const BOTTOM_SHARE = 65;

/** Opacity of each step, darkest at the screen's edge and clear at the last. */
export const scrimOpacities = (steps: number = STEPS): number[] =>
  Array.from({length: steps}, (_, i) => (PEAK * (steps - 1 - i)) / (steps - 1));

const OPACITIES = scrimOpacities();

/**
 * Darkening over the whole backdrop, more at the left and bottom, in steps rather than a
 * gradient, so text laid over a backdrop stays readable.
 */
export const EdgeScrim = () => {
  const left = LEFT_SHARE / STEPS;
  const bottom = BOTTOM_SHARE / STEPS;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View
        style={[StyleSheet.absoluteFill, styles.base]}
        testID="edge-scrim-base"
      />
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
  base: {backgroundColor: colors.scrim.dim, opacity: BASE},
  strip: {backgroundColor: colors.scrim.dim, position: 'absolute'},
  leftStrip: {bottom: 0, top: 0},
  bottomStrip: {left: 0, right: 0},
});
