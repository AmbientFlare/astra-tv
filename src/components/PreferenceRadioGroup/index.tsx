import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {FocusableItem} from '../FocusableItem';
import {colors} from '../../theme';

type RadioValue = string | number | boolean;

interface PreferenceRadioGroupProps<Value extends RadioValue> {
  onSelect: (value: Value) => void;
  options: Array<{label: string; value: Value}>;
  preferredFocusValue?: Value;
  /**
   * False for every group but the first on a page with several, so focus
   * opens at the top instead of on whichever group mounted last.
   */
  claimsFocus?: boolean;
  selectedValue: Value;
  title?: string;
}

export const PreferenceRadioGroup = <Value extends RadioValue>({
  onSelect,
  options,
  preferredFocusValue,
  claimsFocus = true,
  selectedValue,
  title,
}: PreferenceRadioGroupProps<Value>) => (
  <View style={styles.group}>
    {title ? <Text style={styles.title}>{title}</Text> : null}
    <TVFocusGuideView style={styles.row}>
      {options.map((option) => {
        const selected = option.value === selectedValue;

        return (
          <FocusableItem
            hasTVPreferredFocus={
              claimsFocus &&
              option.value === (preferredFocusValue ?? selectedValue)
            }
            key={`${title ?? 'radio'}-${option.label}`}
            onPress={() => onSelect(option.value)}
            style={styles.option}
            testID={`preference-radio-${title ?? 'group'}-${option.label}`}>
            <View style={[styles.circle, selected && styles.circleSelected]}>
              {selected ? <View style={styles.dot} /> : null}
            </View>
            <Text style={styles.text}>{option.label}</Text>
          </FocusableItem>
        );
      })}
    </TVFocusGuideView>
  </View>
);

const styles = StyleSheet.create({
  group: {
    marginBottom: 9,
  },
  title: {
    color: colors.text.primary,
    fontSize: 11,
    fontWeight: '800',
    marginBottom: 5,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  option: {
    alignItems: 'center',
    backgroundColor: colors.surface.control,
    borderRadius: 4,
    flexDirection: 'row',
    minHeight: 26,
    minWidth: 75,
    paddingHorizontal: 7,
  },
  circle: {
    alignItems: 'center',
    borderColor: colors.border.control,
    borderRadius: 5,
    borderWidth: 1,
    height: 10,
    justifyContent: 'center',
    marginRight: 5,
    width: 10,
  },
  circleSelected: {
    borderColor: colors.border.focus,
  },
  dot: {
    backgroundColor: colors.fill.accent,
    borderRadius: 2.5,
    height: 5,
    width: 5,
  },
  text: {
    color: colors.text.primary,
    fontSize: 9.5,
    fontWeight: '700',
  },
});
