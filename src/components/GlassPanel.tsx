import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import {
  TVFocusGuideView,
  useKeplerBackHandler,
} from '@amazon-devices/react-native-kepler';

import {colors} from '../theme';

const PANEL_WIDTH = 360;

const FirstRowContext = createContext<React.MutableRefObject<any> | null>(null);

interface GlassPanelProps {
  title: string;
  onClose: () => void;
  /** Changes when the rows are replaced, so focus returns to the first row. */
  focusKey?: string;
  children: React.ReactNode;
}

/**
 * A glass sheet down the right edge over a dimmed screen. Back calls
 * onClose. Focus is held inside until it closes.
 */
export const GlassPanel = ({
  title,
  onClose,
  focusKey,
  children,
}: GlassPanelProps) => {
  const keplerBackHandler = useKeplerBackHandler();
  const firstRef = useRef<any>(null);

  useEffect(() => {
    const subscription = keplerBackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        onClose();
        return true;
      },
    );

    return () => subscription.remove();
  }, [keplerBackHandler, onClose]);

  // The screen behind still holds focus when the panel opens, and when the
  // rows are swapped the focused one is gone; hasTVPreferredFocus alone does
  // not take it.
  useEffect(() => {
    const timer = setTimeout(() => firstRef.current?.requestTVFocus?.(), 120);
    return () => clearTimeout(timer);
  }, [focusKey]);

  return (
    <View style={styles.scrim} testID="glass-panel-scrim">
      <TVFocusGuideView
        autoFocus
        style={styles.panel}
        testID="glass-panel"
        trapFocusDown
        trapFocusLeft
        trapFocusRight
        trapFocusUp>
        <Text numberOfLines={1} style={styles.title}>
          {title}
        </Text>
        <FirstRowContext.Provider value={firstRef}>
          {children}
        </FirstRowContext.Provider>
      </TVFocusGuideView>
    </View>
  );
};

interface GlassRowProps {
  label: string;
  /** Shown at the right edge: a current value, a tick or a switch state. */
  value?: string;
  /** The row focus lands on when the panel opens or its rows change. */
  first?: boolean;
  accessibilityRole?: 'button' | 'switch' | 'radio' | 'checkbox';
  checked?: boolean;
  onPress: () => void;
  testID?: string;
}

export const GlassRow = ({
  label,
  value,
  first,
  accessibilityRole = 'button',
  checked,
  onPress,
  testID,
}: GlassRowProps) => {
  const firstRef = useContext(FirstRowContext);
  const [focused, setFocused] = useState(false);

  return (
    <TouchableOpacity
      accessibilityRole={accessibilityRole}
      accessibilityState={checked === undefined ? undefined : {checked}}
      activeOpacity={1}
      hasTVPreferredFocus={first}
      ref={first ? firstRef ?? undefined : undefined}
      onBlur={() => setFocused(false)}
      onFocus={() => setFocused(true)}
      onPress={onPress}
      style={[styles.row, focused && styles.rowFocused]}
      testID={testID}>
      <Text
        numberOfLines={1}
        style={[styles.label, focused && styles.labelFocused]}>
        {label}
      </Text>
      {value ? (
        <Text
          numberOfLines={1}
          style={[styles.value, focused && styles.labelFocused]}>
          {value}
        </Text>
      ) : null}
    </TouchableOpacity>
  );
};

/** A small label over a group of rows. */
export const GlassHeading = ({label}: {label: string}) => (
  <Text numberOfLines={1} style={styles.heading}>
    {label}
  </Text>
);

const styles = StyleSheet.create({
  scrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.scrim.dim,
  },
  panel: {
    backgroundColor: colors.surface.glass,
    bottom: 0,
    paddingVertical: 24,
    position: 'absolute',
    right: 0,
    top: 0,
    width: PANEL_WIDTH,
  },
  title: {
    color: colors.text.primary,
    fontSize: 24,
    fontWeight: '700',
    marginBottom: 12,
    paddingHorizontal: 24,
  },
  heading: {
    color: colors.text.secondary,
    fontSize: 20,
    fontWeight: '700',
    marginTop: 12,
    paddingHorizontal: 24,
    paddingVertical: 8,
  },
  row: {
    alignItems: 'center',
    borderRadius: 28,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginHorizontal: 8,
    minHeight: 56,
    paddingHorizontal: 16,
  },
  rowFocused: {backgroundColor: colors.surface.pill},
  label: {color: colors.text.body, flexShrink: 1, fontSize: 22},
  value: {
    color: colors.text.secondary,
    fontSize: 22,
    marginLeft: 12,
    maxWidth: 150,
  },
  labelFocused: {color: colors.text.onAccent, fontWeight: '700'},
});
