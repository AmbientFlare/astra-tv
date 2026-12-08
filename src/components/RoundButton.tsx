import React, {forwardRef} from 'react';
import {StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import {colors} from '../theme';

interface RoundButtonProps {
  /** A text glyph drawn in the circle. */
  icon: string;
  /** Shown under the circle only while the button is focused. */
  label: string;
  focused?: boolean;
  onPress: () => void;
  onFocus?: () => void;
  onBlur?: () => void;
  testID?: string;
}

const SIZE = 56;

export const RoundButton = forwardRef<any, RoundButtonProps>(
  ({focused = false, icon, label, onBlur, onFocus, onPress, testID}, ref) => (
    <View style={styles.wrap}>
      <TouchableOpacity
        ref={ref}
        accessibilityLabel={label}
        accessibilityRole="button"
        activeOpacity={1}
        onBlur={onBlur}
        onFocus={onFocus}
        onPress={onPress}
        style={[styles.circle, focused && styles.circleFocused]}
        testID={testID}>
        <Text style={[styles.icon, focused && styles.iconFocused]}>{icon}</Text>
      </TouchableOpacity>
      {focused ? (
        <Text numberOfLines={1} style={styles.label}>
          {label}
        </Text>
      ) : null}
    </View>
  ),
);

const styles = StyleSheet.create({
  wrap: {alignItems: 'center', width: SIZE},
  circle: {
    alignItems: 'center',
    backgroundColor: colors.surface.glass,
    borderRadius: SIZE / 2,
    height: SIZE,
    justifyContent: 'center',
    width: SIZE,
  },
  circleFocused: {backgroundColor: colors.surface.pill},
  icon: {color: colors.text.primary, fontSize: 24, fontWeight: '700'},
  iconFocused: {color: colors.text.onAccent},
  label: {
    color: colors.text.body,
    fontSize: 22,
    marginTop: 8,
    position: 'absolute',
    top: SIZE,
    width: 200,
    textAlign: 'center',
  },
});
