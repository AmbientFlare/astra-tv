import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {FocusableItem} from '../../components/FocusableItem';
import {LANGUAGES, Locale} from '../../i18n';
import {colors} from '../../theme';

// Shown before any language is chosen, so the prompt is written in every
// language rather than read through t().
const PROMPTS = [
  'Sprache wählen',
  'Elige tu idioma',
  'Choisissez votre langue',
  'Scegli la lingua',
  'Escolha seu idioma',
].join('  ·  ');

interface LanguagePickerScreenProps {
  onSelect: (locale: Locale) => void;
}

export const LanguagePickerScreen = ({onSelect}: LanguagePickerScreenProps) => (
  <View style={styles.screen} testID="language-picker">
    <Text style={styles.logo}>Astra</Text>
    <Text style={styles.title}>Choose your language</Text>
    <Text style={styles.subtitle}>{PROMPTS}</Text>
    <View style={styles.grid}>
      {LANGUAGES.map((language, index) => (
        <FocusableItem
          accessibilityLabel={language.name}
          hasTVPreferredFocus={index === 0}
          key={language.locale}
          onPress={() => onSelect(language.locale)}
          style={styles.option}
          testID={`language-${language.locale}`}>
          <Text style={styles.optionText}>{language.name}</Text>
        </FocusableItem>
      ))}
    </View>
  </View>
);

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.surface.screen,
    paddingHorizontal: 72,
    paddingVertical: 38,
  },
  logo: {
    color: colors.text.primary,
    fontSize: 41,
    fontWeight: '800',
    letterSpacing: 0,
    marginBottom: 18,
  },
  title: {
    color: colors.text.primary,
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 6,
  },
  subtitle: {
    color: colors.text.secondary,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 18,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    width: 415,
  },
  option: {
    width: 130,
    height: 50,
    borderRadius: 4,
    backgroundColor: colors.surface.card,
    borderColor: colors.border.hairline,
    borderWidth: 0.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionText: {
    color: colors.text.primary,
    fontSize: 14,
    fontWeight: '700',
  },
});
