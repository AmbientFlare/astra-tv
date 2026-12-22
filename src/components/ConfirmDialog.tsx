import React, {useEffect, useRef, useState} from 'react';
import {StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import {
  TVFocusGuideView,
  useKeplerBackHandler,
} from '@amazon-devices/react-native-kepler';
import {t} from '../i18n';
import {colors} from '../theme';

interface ConfirmDialogProps {
  title: string;
  onConfirm: () => void;
  /** Cancel button and Back both call this. */
  onCancel: () => void;
}

type ButtonId = 'cancel' | 'confirm';

/** A centred question with Cancel (focused first) and Confirm. */
export const ConfirmDialog = ({
  title,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) => {
  const keplerBackHandler = useKeplerBackHandler();
  const cancelRef = useRef<any>(null);
  const [focused, setFocused] = useState<ButtonId | null>(null);

  useEffect(() => {
    const subscription = keplerBackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        onCancel();
        return true;
      },
    );

    return () => subscription.remove();
  }, [keplerBackHandler, onCancel]);

  // The screen behind still holds focus when the dialog opens, and
  // hasTVPreferredFocus alone does not take it.
  useEffect(() => {
    const timer = setTimeout(() => cancelRef.current?.requestTVFocus?.(), 120);
    return () => clearTimeout(timer);
  }, []);

  const button = (id: ButtonId, label: string, onPress: () => void) => (
    <TouchableOpacity
      accessibilityRole="button"
      activeOpacity={1}
      hasTVPreferredFocus={id === 'cancel'}
      onBlur={() => setFocused((now) => (now === id ? null : now))}
      onFocus={() => setFocused(id)}
      onPress={onPress}
      ref={id === 'cancel' ? cancelRef : undefined}
      style={[styles.button, focused === id && styles.buttonFocused]}
      testID={`confirm-${id}`}>
      <Text style={[styles.buttonText, focused === id && styles.textFocused]}>
        {label}
      </Text>
    </TouchableOpacity>
  );

  return (
    <View style={styles.scrim} testID="confirm-dialog">
      <TVFocusGuideView
        autoFocus
        style={styles.panel}
        trapFocusDown
        trapFocusLeft
        trapFocusRight
        trapFocusUp>
        <Text style={styles.title}>{title}</Text>
        <View style={styles.buttons}>
          {button('cancel', t('common.cancel'), onCancel)}
          {button('confirm', t('common.confirm'), onConfirm)}
        </View>
      </TVFocusGuideView>
    </View>
  );
};

const styles = StyleSheet.create({
  scrim: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    backgroundColor: colors.scrim.dim,
    justifyContent: 'center',
  },
  panel: {
    backgroundColor: colors.surface.glass,
    borderRadius: 14,
    gap: 16,
    maxWidth: 640,
    padding: 24,
    width: 640,
  },
  title: {color: colors.text.primary, fontSize: 28, fontWeight: '700'},
  buttons: {flexDirection: 'row', gap: 16},
  button: {
    alignItems: 'center',
    borderRadius: 14,
    flex: 1,
    justifyContent: 'center',
    minHeight: 64,
  },
  buttonFocused: {backgroundColor: colors.surface.pill},
  buttonText: {color: colors.text.body, fontSize: 24, fontWeight: '700'},
  textFocused: {color: colors.text.onAccent},
});
