import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {FocusableItem} from '../../components/FocusableItem';
import {t} from '../../i18n';
import {colors} from '../../theme';
import {CHARACTER_KEYS} from './searchModel';

const COLUMNS = 6;
const KEY_WIDTH = 48;
// Seven rows must fit under the search box on a 540-tall screen.
const KEY_HEIGHT = 38;
const KEY_GAP = 5;

const CHARACTERS = CHARACTER_KEYS.filter((key) => key.length === 1);

interface LetterGridProps {
  onKey: (key: string) => void;
  onKeyboard: () => void;
  onDone: () => void;
  /** For screens that hand focus back with requestTVFocus (first key). */
  focusRef?: React.Ref<any>;
  /** Called with the key that takes focus, so focus can come back to it. */
  onKeyFocus?: (node: any) => void;
}

const Key = ({
  label,
  keyName,
  onPress,
  span = 1,
  preferred,
  focusRef,
  onKeyFocus,
}: {
  label: string;
  keyName: string;
  onPress: () => void;
  span?: number;
  preferred?: boolean;
  focusRef?: React.Ref<any>;
  onKeyFocus?: (node: any) => void;
}) => {
  const [focused, setFocused] = React.useState(false);
  const node = React.useRef<any>(null);
  const setNode = React.useCallback(
    (value: any) => {
      node.current = value;
      if (typeof focusRef === 'function') {
        focusRef(value);
      } else if (focusRef) {
        (focusRef as React.MutableRefObject<any>).current = value;
      }
    },
    [focusRef],
  );
  return (
    <FocusableItem
      accessibilityLabel={label}
      focus="none"
      focusRef={setNode}
      focusedStyle={styles.keyFocused}
      hasTVPreferredFocus={preferred}
      onBlur={() => setFocused(false)}
      onFocus={() => {
        setFocused(true);
        onKeyFocus?.(node.current);
      }}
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
  onKeyFocus,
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
              onKeyFocus={onKeyFocus}
              onPress={() => onKey(key)}
              preferred={rowIndex === 0 && index === 0}
            />
          ))}
        </View>
      ))}
      <View style={styles.row} testID={`search-row-${rows.length}`}>
        <Key
          keyName="space"
          onKeyFocus={onKeyFocus}
          label={t('search.space')}
          onPress={() => onKey('space')}
          span={2}
        />
        <Key
          keyName="backspace"
          onKeyFocus={onKeyFocus}
          label="⌫"
          onPress={() => onKey('backspace')}
        />
        <Key
          keyName="clear"
          onKeyFocus={onKeyFocus}
          label={t('search.clear')}
          onPress={() => onKey('clear')}
        />
        <Key
          keyName="keyboard"
          onKeyFocus={onKeyFocus}
          label="⌨"
          onPress={onKeyboard}
        />
        <Key
          keyName="done"
          onKeyFocus={onKeyFocus}
          label={t('player.done')}
          onPress={onDone}
        />
      </View>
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
    fontSize: 18,
    fontWeight: '700',
    paddingHorizontal: 4,
  },
  labelFocused: {color: colors.text.onAccent},
});
