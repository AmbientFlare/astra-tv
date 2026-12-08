import React from 'react';
import {StyleSheet} from 'react-native';
import {GlassPanel, GlassRow} from '../../components/GlassPanel';
import {TVTextInput} from '../../components/TVTextInput';
import {t} from '../../i18n';
import {colors} from '../../theme';

interface SearchPanelProps {
  draft: string;
  onChangeDraft: (text: string) => void;
  /** The keyboard's Done: apply what is typed now and close. */
  onSubmit: () => void;
  onClear: () => void;
  onClose: () => void;
}

/** The library's own search, in a panel down the right edge. */
export const SearchPanel = ({
  draft,
  onChangeDraft,
  onSubmit,
  onClear,
  onClose,
}: SearchPanelProps) => (
  <GlassPanel title={t('library.search')} onClose={onClose}>
    <TVTextInput
      autoCorrect={false}
      auxOptions={`title:${t('library.searchKeyboardTitle')}`}
      hasTVPreferredFocus={true}
      inputMode="search"
      inputStyle={styles.inputText}
      keyboardType="default"
      onChangeText={onChangeDraft}
      onSubmitEditing={onSubmit}
      placeholder={t('library.searchPlaceholder')}
      placeholderTextColor={colors.text.faint}
      style={styles.input}
      testID="library-search-input"
      value={draft}
    />
    {draft ? (
      <GlassRow
        label={t('library.clearSearch')}
        onPress={onClear}
        testID="library-search-clear"
      />
    ) : null}
  </GlassPanel>
);

const styles = StyleSheet.create({
  input: {
    backgroundColor: colors.surface.card,
    borderColor: colors.border.focus,
    borderRadius: 28,
    borderWidth: 1.5,
    marginBottom: 8,
    marginHorizontal: 8,
    minHeight: 56,
    paddingHorizontal: 16,
  },
  inputText: {color: colors.text.primary, fontSize: 22},
});
