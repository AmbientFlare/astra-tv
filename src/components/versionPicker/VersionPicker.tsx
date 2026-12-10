import React, {useEffect, useRef, useState} from 'react';
import {StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import {
  TVFocusGuideView,
  useKeplerBackHandler,
} from '@amazon-devices/react-native-kepler';

import {colors} from '../../theme';
import type {VersionOption} from './versions';

interface VersionPickerProps {
  title: string;
  options: VersionOption[];
  onPick: (id: string) => void;
  onClose: () => void;
  /** Each row's testID is this followed by its option id. */
  testIDPrefix?: string;
}

/** A centred list of the versions of one item; each row is a name over its detail. */
export const VersionPicker = ({
  onClose,
  onPick,
  options,
  testIDPrefix = 'version-option-',
  title,
}: VersionPickerProps) => {
  const keplerBackHandler = useKeplerBackHandler();
  const firstRef = useRef<any>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);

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

  // The screen behind the picker still holds focus when it opens, and
  // hasTVPreferredFocus alone does not take it.
  useEffect(() => {
    const timer = setTimeout(() => firstRef.current?.requestTVFocus?.(), 120);
    return () => clearTimeout(timer);
  }, []);

  return (
    <View style={styles.scrim} testID="version-picker">
      <TVFocusGuideView
        autoFocus
        style={styles.panel}
        trapFocusDown
        trapFocusLeft
        trapFocusRight
        trapFocusUp>
        <Text style={styles.title}>{title}</Text>
        {options.map((option, index) => {
          const focused = focusedId === option.id;

          return (
            <TouchableOpacity
              accessibilityRole="button"
              activeOpacity={1}
              hasTVPreferredFocus={index === 0}
              key={option.id}
              ref={index === 0 ? firstRef : undefined}
              onBlur={() => setFocusedId(null)}
              onFocus={() => setFocusedId(option.id)}
              onPress={() => onPick(option.id)}
              style={[styles.row, focused && styles.rowFocused]}
              testID={`${testIDPrefix}${option.id}`}>
              <Text
                numberOfLines={1}
                style={[styles.name, focused && styles.nameFocused]}>
                {option.name}
              </Text>
              <Text numberOfLines={1} style={styles.detail}>
                {option.detail}
              </Text>
            </TouchableOpacity>
          );
        })}
      </TVFocusGuideView>
    </View>
  );
};

const styles = StyleSheet.create({
  scrim: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    backgroundColor: colors.scrim.dim,
    justifyContent: 'center',
  },
  panel: {
    backgroundColor: colors.surface.glass,
    borderRadius: 14,
    maxWidth: 640,
    padding: 16,
    width: 640,
  },
  title: {
    color: colors.text.primary,
    fontSize: 24,
    fontWeight: '700',
    marginBottom: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  row: {
    borderRadius: 14,
    justifyContent: 'center',
    minHeight: 72,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  rowFocused: {backgroundColor: colors.surface.pill},
  name: {color: colors.text.body, fontSize: 24, fontWeight: '700'},
  nameFocused: {color: colors.text.onAccent},
  detail: {color: colors.text.muted, fontSize: 22},
});
