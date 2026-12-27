import React from 'react';
import {ScrollView, StyleSheet, Text, View} from 'react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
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

/**
 * The letters down the right edge: jump to the titles that start with one.
 *
 * Drawn again only when its props change. The screen draws on every focus
 * move, and drawing all the letters each time cost the stick most of the
 * time between two rows of a held key.
 */
export const AlphaBar = React.memo(function AlphaBarView({
  activeLetter,
  keyRefs,
  focusedRef,
  onFocusLetter,
  onPress,
}: AlphaBarProps) {
  return (
    // A fixed column: left to size itself, the bar took half the page and
    // squeezed the posters into a strip.
    <View style={styles.column} testID="library-alpha-column">
      {/* UP and DOWN move through the letters (the keys handle them), never
        off the ends onto Sort above or anything below. */}
      <TVFocusGuideView
        style={styles.bar}
        trapFocusDown
        trapFocusRight
        trapFocusUp>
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
      </TVFocusGuideView>
    </View>
  );
});

/**
 * The bar's room, held while the bar is hidden: the grid keeps one width, so
 * its posters are never resized under it.
 */
export const AlphaSpacer = () => (
  <View style={styles.column} testID="library-alpha-column" />
);

const styles = StyleSheet.create({
  column: {flexGrow: 0, flexShrink: 0, marginLeft: 6, width: 20},
  bar: {flex: 1},
  key: {
    alignItems: 'center',
    borderRadius: 8,
    height: 16,
    justifyContent: 'center',
  },
  keyActive: {backgroundColor: colors.surface.selected},
  text: {color: colors.text.primary, fontSize: 10, fontWeight: '700'},
});
