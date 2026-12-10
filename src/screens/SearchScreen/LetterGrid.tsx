import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {FocusableItem} from '../../components/FocusableItem';
import {t} from '../../i18n';
import {colors} from '../../theme';
import {CHARACTER_KEYS} from './searchModel';

const COLUMNS = 6;
const KEY_WIDTH = 64;
// Seven rows must fit under the search box on a 540-tall screen.
const KEY_HEIGHT = 48;
const KEY_GAP = 6;

const CHARACTERS = CHARACTER_KEYS.filter((key) => key.length === 1);

interface LetterGridProps {
  onKey: (key: string) => void;
  onKeyboard: () => void;
  onDone: () => void;
  /** For screens that hand focus back with requestTVFocus (first key). */
  focusRef?: React.Ref<any>;
  /** Where Right from the last column goes, as a TVFocusGuideView
      destinations list; the results pane, in the search screen. */
  destinations?: any[];
}

const Key = ({
  label,
  keyName,
  onPress,
  span = 1,
  preferred,
  focusRef,
}: {
  label: string;
  keyName: string;
  onPress: () => void;
  span?: number;
  preferred?: boolean;
  focusRef?: React.Ref<any>;
}) => {
  const [focused, setFocused] = React.useState(false);
  return (
    <FocusableItem
      accessibilityLabel={label}
      focus="none"
      focusRef={focusRef}
      focusedStyle={styles.keyFocused}
      hasTVPreferredFocus={preferred}
      onBlur={() => setFocused(false)}
      onFocus={() => setFocused(true)}
      onPress={onPress}
      style={[styles.key, {width: KEY_WIDTH * span + KEY_GAP * (span - 1)}]}
      testID={`search-key-${keyName}`}>
      <Text
        adjustsFontSizeToFit
        numberOfLines={1}
        style={[styles.label, focused && styles.labelFocused]}>
        {label}
      </Text>
    </FocusableItem>
  );
};

export const LetterGrid = ({
  onKey,
  onKeyboard,
  onDone,
  focusRef,
  destinations,
}: LetterGridProps) => {
  const rows: string[][] = [];
  for (let i = 0; i < CHARACTERS.length; i += COLUMNS) {
    rows.push(CHARACTERS.slice(i, i + COLUMNS));
  }
  return (
    <View style={styles.grid} testID="search-grid">
      {rows.map((row, rowIndex) => (
        <View key={row[0]} style={styles.row} testID={`search-row-${rowIndex}`}>
          {row.map((key, index) => (
            <Key
              focusRef={rowIndex === 0 && index === 0 ? focusRef : undefined}
              key={key}
              keyName={key}
              label={key}
              onPress={() => onKey(key)}
              preferred={rowIndex === 0 && index === 0}
            />
          ))}
        </View>
      ))}
      <View style={styles.row} testID={`search-row-${rows.length}`}>
        <Key
          keyName="space"
          label={t('search.space')}
          onPress={() => onKey('space')}
          span={2}
        />
        <Key keyName="backspace" label="⌫" onPress={() => onKey('backspace')} />
        <Key
          keyName="clear"
          label={t('search.clear')}
          onPress={() => onKey('clear')}
        />
        <Key keyName="keyboard" label="⌨" onPress={onKeyboard} />
        <Key keyName="done" label={t('player.done')} onPress={onDone} />
      </View>
      {/* A strip past the last column: Right lands here and the guide hands
          focus to the results pane, as Home does between the rail and rows. */}
      <TVFocusGuideView
        destinations={destinations}
        pointerEvents="none"
        style={styles.exit}
        testID="search-grid-exit"
      />
    </View>
  );
};

const styles = StyleSheet.create({
  grid: {
    gap: KEY_GAP,
    width: KEY_WIDTH * COLUMNS + KEY_GAP * (COLUMNS - 1),
  },
  row: {flexDirection: 'row', gap: KEY_GAP},
  key: {
    height: KEY_HEIGHT,
    borderRadius: 8,
    backgroundColor: colors.surface.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyFocused: {backgroundColor: colors.surface.pill},
  label: {
    color: colors.text.primary,
    fontSize: 24,
    fontWeight: '700',
    paddingHorizontal: 4,
  },
  labelFocused: {color: colors.text.onAccent},
  exit: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: -KEY_GAP,
    width: 1,
  },
});
