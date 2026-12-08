import React from 'react';
import {ScrollView, StyleSheet, Text} from 'react-native';
import {FocusableItem} from '../../components/FocusableItem';
import {colors} from '../../theme';
import {ALPHA_KEYS, type AlphaKey} from './alphaIndex';

interface AlphaBarProps {
  activeLetter: AlphaKey;
  /** Each key's node, so the screen can hand focus to one. */
  keyRefs: React.MutableRefObject<Partial<Record<AlphaKey, any>>>;
  /** True while one of the keys holds focus. */
  focusedRef: React.MutableRefObject<boolean>;
  onFocusLetter: (letter: AlphaKey) => void;
  onPress: (letter: AlphaKey) => void;
}

/** The letters down the right edge: jump to the titles that start with one. */
export const AlphaBar = ({
  activeLetter,
  keyRefs,
  focusedRef,
  onFocusLetter,
  onPress,
}: AlphaBarProps) => (
  <ScrollView
    style={styles.bar}
    showsVerticalScrollIndicator={false}
    testID="library-alpha-bar">
    {ALPHA_KEYS.map((letter) => (
      <FocusableItem
        key={letter}
        focusRef={(node) => {
          keyRefs.current[letter] = node;
        }}
        onFocus={() => {
          focusedRef.current = true;
          onFocusLetter(letter);
        }}
        onBlur={() => {
          focusedRef.current = false;
        }}
        onPress={() => onPress(letter)}
        style={[styles.key, activeLetter === letter && styles.keyActive]}
        testID={`library-alpha-${letter}`}>
        <Text style={styles.text}>{letter}</Text>
      </FocusableItem>
    ))}
  </ScrollView>
);

const styles = StyleSheet.create({
  bar: {marginLeft: 8, width: 48},
  key: {
    alignItems: 'center',
    borderRadius: 20,
    height: 40,
    justifyContent: 'center',
  },
  keyActive: {backgroundColor: colors.surface.selected},
  text: {color: colors.text.primary, fontSize: 22, fontWeight: '700'},
});
