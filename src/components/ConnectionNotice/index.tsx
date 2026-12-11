import React, {useEffect, useRef, useState} from 'react';
import {StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {t} from '../../i18n';
import {FOCUS_BORDER_WIDTH, colors, focusStyles} from '../../theme';

interface ConnectionNoticeProps {
  checking: boolean;
  onRetry: () => void;
  /** The player offers a way out as well; browse screens use Back. */
  onBack?: () => void;
  stillOffline?: boolean;
  /**
   * The player draws the notice only: it takes no focus and no presses, and
   * its own key handling highlights the button at `focusIndex` (0 Retry,
   * 1 Back).
   */
  inert?: boolean;
  focusIndex?: number;
}

const NoticeButton = ({
  label,
  onPress,
  preferred,
  testID,
  buttonRef,
  inert,
  highlighted,
}: {
  label: string;
  onPress: () => void;
  preferred?: boolean;
  testID: string;
  buttonRef?: React.MutableRefObject<any>;
  inert?: boolean;
  highlighted?: boolean;
}) => {
  const [isFocused, setFocused] = useState(false);
  if (inert) {
    return (
      <View
        style={[styles.button, highlighted && focusStyles.control]}
        testID={testID}>
        <Text style={styles.buttonLabel}>{label}</Text>
      </View>
    );
  }
  return (
    <TouchableOpacity
      accessibilityLabel={label}
      accessibilityRole="button"
      activeOpacity={1}
      hasTVPreferredFocus={preferred}
      onBlur={() => setFocused(false)}
      onFocus={() => setFocused(true)}
      onPress={onPress}
      ref={buttonRef}
      style={[styles.button, isFocused && focusStyles.control]}
      testID={testID}>
      <Text style={styles.buttonLabel}>{label}</Text>
    </TouchableOpacity>
  );
};

export const ConnectionNotice = ({
  checking,
  onRetry,
  onBack,
  stillOffline,
  inert = false,
  focusIndex = -1,
}: ConnectionNoticeProps) => {
  const retryRef = useRef<any>(null);

  // Same reason as CapabilityNotice: focus must land on Retry, not on
  // whatever the screen underneath had focused.
  useEffect(() => {
    if (inert) {
      return undefined;
    }
    const timer = setTimeout(() => {
      retryRef.current?.requestTVFocus?.();
    }, 120);
    return () => clearTimeout(timer);
  }, [inert]);

  const Card = inert ? View : TVFocusGuideView;
  const cardProps = inert
    ? {}
    : {
        autoFocus: true,
        trapFocusDown: true,
        trapFocusLeft: true,
        trapFocusRight: true,
        trapFocusUp: true,
      };
  return (
    <View style={styles.backdrop} testID="connection-notice">
      <Card {...cardProps} style={styles.card}>
        <Text style={styles.title}>{t('connection.title')}</Text>
        <Text style={styles.body}>{t('connection.body')}</Text>
        {stillOffline ? (
          <Text style={styles.body} testID="connection-still-offline">
            {t('connection.stillOffline')}
          </Text>
        ) : null}
        <View style={styles.buttons}>
          <NoticeButton
            buttonRef={retryRef}
            label={checking ? t('connection.checking') : t('common.retry')}
            onPress={onRetry}
            preferred
            testID="connection-retry"
            inert={inert}
            highlighted={focusIndex === 0}
          />
          {onBack ? (
            <NoticeButton
              label={t('common.back')}
              onPress={onBack}
              testID="connection-back"
              inert={inert}
              highlighted={focusIndex === 1}
            />
          ) : null}
        </View>
      </Card>
    </View>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    alignItems: 'center',
    backgroundColor: colors.scrim.heavy,
    bottom: 0,
    justifyContent: 'center',
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
    zIndex: 40,
  },
  card: {
    backgroundColor: colors.surface.sunken,
    borderColor: colors.border.subtle,
    borderRadius: 9,
    borderWidth: 0.5,
    maxWidth: 450,
    paddingHorizontal: 24,
    paddingVertical: 20,
  },
  title: {
    color: colors.text.primary,
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 12,
  },
  body: {
    color: colors.text.secondary,
    fontSize: 11,
    lineHeight: 16,
    marginBottom: 9,
  },
  buttons: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 7,
  },
  button: {
    backgroundColor: colors.surface.control,
    borderColor: 'transparent',
    borderRadius: 5,
    borderWidth: FOCUS_BORDER_WIDTH,
    paddingHorizontal: 22 - FOCUS_BORDER_WIDTH,
    paddingVertical: 8 - FOCUS_BORDER_WIDTH,
  },
  buttonLabel: {
    color: colors.text.primary,
    fontSize: 12,
    fontWeight: '600',
  },
});
