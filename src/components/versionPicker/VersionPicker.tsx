import React, {useEffect, useRef, useState} from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  TVFocusGuideView,
  useKeplerBackHandler,
} from '@amazon-devices/react-native-kepler';

import {colors} from '../../theme';
import {scrollToReveal} from '../detail/useKeepInView';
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
  // Focus starts on the ticked row, so a long list opens where the viewer is.
  const startIndex = Math.max(
    0,
    options.findIndex((option) => option.selected),
  );
  const startId = options[startIndex]?.id;
  const startRef = useRef<any>(null);
  const startShown = useRef(false);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const listRef = useRef<ScrollView>(null);
  const offset = useRef(0);
  const viewport = useRef(0);
  const rows = useRef(new Map<string, {y: number; height: number}>());

  // The list does not follow focus on the device, and focus only moves to a
  // row it can see, so a focused row is brought in with a row's room around it.
  const reveal = (id: string) => {
    const row = rows.current.get(id);
    if (!row || viewport.current <= 0) {
      return;
    }
    const y = scrollToReveal(
      row,
      {offset: offset.current, viewport: viewport.current},
      REVEAL_MARGIN,
    );
    if (y !== null) {
      offset.current = y;
      listRef.current?.scrollTo({y, animated: true});
    }
  };

  // Focus only moves to a row the list can see, so a ticked row further down
  // is scrolled to once, as soon as both it and the list are laid out.
  const showStart = () => {
    if (
      startShown.current ||
      startIndex === 0 ||
      !startId ||
      !rows.current.has(startId) ||
      viewport.current <= 0
    ) {
      return;
    }
    startShown.current = true;
    reveal(startId);
  };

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
    const timer = setTimeout(() => startRef.current?.requestTVFocus?.(), 120);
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
        <ScrollView
          onLayout={(event) => {
            viewport.current = event.nativeEvent.layout.height;
            showStart();
          }}
          onScroll={(event) => {
            offset.current = event.nativeEvent.contentOffset.y;
          }}
          ref={listRef}
          scrollEventThrottle={16}
          style={styles.list}>
          {options.map((option, index) => {
            const focused = focusedId === option.id;

            return (
              <TouchableOpacity
                accessibilityRole="button"
                activeOpacity={1}
                hasTVPreferredFocus={index === startIndex}
                key={option.id}
                ref={index === startIndex ? startRef : undefined}
                onBlur={() => setFocusedId(null)}
                onFocus={() => {
                  setFocusedId(option.id);
                  reveal(option.id);
                }}
                onLayout={(event) => {
                  const {y, height} = event.nativeEvent.layout;
                  rows.current.set(option.id, {y, height});
                  if (option.id === startId) {
                    showStart();
                  }
                }}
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
        </ScrollView>
      </TVFocusGuideView>
    </View>
  );
};

/** Room kept around a focused row: about one more row. */
const REVEAL_MARGIN = 40;

const styles = StyleSheet.create({
  scrim: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    backgroundColor: colors.scrim.dim,
    justifyContent: 'center',
  },
  panel: {
    backgroundColor: colors.surface.glass,
    borderRadius: 12,
    maxHeight: 460,
    padding: 10,
    width: 400,
  },
  title: {
    color: colors.text.primary,
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  list: {flexGrow: 0, maxHeight: 410},
  row: {
    borderRadius: 8,
    justifyContent: 'center',
    minHeight: 34,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  rowFocused: {backgroundColor: colors.surface.pill},
  name: {color: colors.text.body, fontSize: 12, fontWeight: '700'},
  nameFocused: {color: colors.text.onAccent},
  detail: {color: colors.text.muted, fontSize: 10},
});
