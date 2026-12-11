import React, {forwardRef, useCallback} from 'react';
import type {AccessibilityRole, StyleProp, ViewStyle} from 'react-native';
import AstraPressTargetNative from './AstraPressTargetSpec';
import {pressTargetCommands} from './AstraPressTargetCommands';

/** Why a long press fired: Select held, or the remote's menu key. */
export type LongPressReason = 'hold' | 'menu';

export interface AstraPressTargetProps {
  /** Select released before the hold time. */
  onPress(): void;
  /** Select held for the hold time, or menu pressed; never with onPress. */
  onLongPress?(reason: LongPressReason): void;
  onFocus?(): void;
  onBlur?(): void;
  hasTVPreferredFocus?: boolean;
  accessibilityLabel?: string;
  accessibilityRole?: AccessibilityRole;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  children?: React.ReactNode;
}

export type AstraPressTargetRef = React.ElementRef<
  typeof AstraPressTargetNative
> & {
  requestTVFocus?(): void;
};

/**
 * A focusable box that tells a press from a long press. Native code watches
 * Select: released within the hold time it is a press, held past it a long
 * press, and a long press is never followed by a press. Other keys move
 * focus as usual.
 */
export const AstraPressTarget = forwardRef<
  AstraPressTargetRef,
  AstraPressTargetProps
>(function AstraPressTarget(
  {
    onPress,
    onLongPress,
    onFocus,
    onBlur,
    hasTVPreferredFocus,
    accessibilityLabel,
    accessibilityRole,
    style,
    testID,
    children,
  },
  ref,
) {
  // The platform adds requestTVFocus to <View> refs only, so the target's
  // own ref gets one that asks native code for focus, unless it has one.
  const attach = useCallback(
    (instance: AstraPressTargetRef | null) => {
      if (instance && typeof instance.requestTVFocus !== 'function') {
        instance.requestTVFocus = () => pressTargetCommands.focus(instance);
      }
      if (typeof ref === 'function') {
        ref(instance);
      } else if (ref) {
        ref.current = instance;
      }
    },
    [ref],
  );
  return (
    <AstraPressTargetNative
      ref={attach}
      focusable
      hasTVPreferredFocus={hasTVPreferredFocus}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole={accessibilityRole}
      testID={testID}
      style={style}
      onPress={() => onPress()}
      onLongPress={(e) =>
        onLongPress?.(e.nativeEvent.reason === 'menu' ? 'menu' : 'hold')
      }
      onFocusChange={(e) => (e.nativeEvent.focused ? onFocus?.() : onBlur?.())}>
      {children}
    </AstraPressTargetNative>
  );
});
