import React, {useCallback, useEffect, useRef} from 'react';
import {Keyboard, StyleSheet} from 'react-native';
import type {TextInput} from '@amazon-devices/react-native-kepler';
import {TVTextInput} from '../../components/TVTextInput';
import {t} from '../../i18n';

export type KeyboardFieldName = 'address' | 'username' | 'password';

/**
 * The system keyboard's field for a natively drawn text box. The screen
 * mounts it only while typing, so it opens the keyboard at once and nothing
 * else can focus it; what is typed goes back through `onChangeText`.
 */
export const KeyboardField = ({
  field,
  value,
  onChangeText,
  onClose,
}: {
  field: KeyboardFieldName;
  value: string;
  onChangeText: (text: string) => void;
  onClose: () => void;
}) => {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  // Stable, so the field is focused (keyboard opened) once per mount.
  const focus = useCallback((node: TextInput | null) => {
    node?.focus?.();
  }, []);

  // Back on the system keyboard hides it and leaves the field focused.
  useEffect(() => {
    const sub = Keyboard.addListener('keyboardDidHide', () =>
      closeRef.current(),
    );
    return () => sub.remove();
  }, []);

  return (
    <TVTextInput
      autoCapitalize="none"
      autoCorrect={false}
      auxOptions={
        field === 'password'
          ? `title:${t('setup.password')};password:true`
          : `title:${t(
              field === 'address' ? 'setup.serverUrl' : 'setup.username',
            )}`
      }
      inputMode={field === 'address' ? 'url' : 'text'}
      keyboardType={field === 'address' ? 'url' : 'default'}
      onBlur={onClose}
      onChangeText={onChangeText}
      onSubmitEditing={onClose}
      ref={focus}
      secureTextEntry={field === 'password'}
      style={styles.hidden}
      testID={`onboarding-input-${field}`}
      value={value}
    />
  );
};

const styles = StyleSheet.create({
  hidden: {height: 1, opacity: 0, position: 'absolute', width: 1},
});
