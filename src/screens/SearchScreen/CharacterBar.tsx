import React from 'react';
import {ScrollView, StyleSheet, Text, View} from 'react-native';
import {FocusableItem} from '../../components/FocusableItem';
import {colors} from '../../theme';
import {CHARACTER_KEYS} from './searchModel';

const labels: Record<string, string> = {
  space: '␣',
  backspace: '⌫',
  clear: 'Clear',
  keyboard: '⌨',
};

export const CharacterBar = ({
  onKey,
  onKeyboard,
}: {
  onKey: (key: string) => void;
  onKeyboard: () => void;
}) => (
  <ScrollView
    horizontal
    showsHorizontalScrollIndicator={false}
    style={styles.scroll}
    contentContainerStyle={styles.bar}>
    {CHARACTER_KEYS.map((key, index) => (
      <FocusableItem
        key={key}
        hasTVPreferredFocus={index === 0}
        onPress={() => (key === 'keyboard' ? onKeyboard() : onKey(key))}
        style={styles.key}
        testID={`search-key-${key}`}>
        <Text style={styles.label}>{labels[key] ?? key}</Text>
      </FocusableItem>
    ))}
  </ScrollView>
);

const styles = StyleSheet.create({
  scroll: {flexGrow: 0, marginTop: 5},
  bar: {alignItems: 'center', gap: 3},
  key: {
    width: 21,
    height: 24,
    borderRadius: 3,
    backgroundColor: colors.surface.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {color: colors.text.primary, fontSize: 9, fontWeight: '700'},
});
