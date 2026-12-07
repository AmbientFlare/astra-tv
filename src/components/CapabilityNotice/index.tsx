import React, {useEffect, useRef, useState} from 'react';
import {StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {t} from '../../i18n';
import {FOCUS_BORDER_WIDTH, colors, focusStyles} from '../../theme';

export const capabilityNoticeTitle = () => t('capabilityNotice.title');

/**
 * Shown once, and only to someone who said the server has hardware
 * transcoding, after a forced re-encode produced nothing. That gap between
 * what was stated and what happened is usually a real fault worth fixing --
 * a GPU that has dropped out of its container is the common one -- so the
 * wording points at the server rather than at the answer given here.
 */
export const capabilityNoticeBody = (serverName: string) => [
  t('capabilityNotice.body1', {name: serverName}),
  t('capabilityNotice.body2'),
  t('capabilityNotice.body3'),
];

interface CapabilityNoticeProps {
  onDismiss: () => void;
  serverName: string;
}

export const CapabilityNotice = ({
  onDismiss,
  serverName,
}: CapabilityNoticeProps) => {
  const buttonRef = useRef<any>(null);
  const [isFocused, setFocused] = useState(false);

  // Same reason as WhatsNewNotice: the screen behind has already claimed
  // focus, so the first centre press would navigate instead of dismissing.
  useEffect(() => {
    const timer = setTimeout(() => {
      buttonRef.current?.requestTVFocus?.();
    }, 120);
    return () => clearTimeout(timer);
  }, []);

  return (
    <View style={styles.backdrop} testID="capability-notice">
      <TVFocusGuideView
        autoFocus
        trapFocusDown
        trapFocusLeft
        trapFocusRight
        trapFocusUp
        style={styles.card}>
        <Text style={styles.title}>{capabilityNoticeTitle()}</Text>
        {capabilityNoticeBody(serverName).map((paragraph) => (
          <Text key={paragraph.slice(0, 24)} style={styles.body}>
            {paragraph}
          </Text>
        ))}
        <TouchableOpacity
          accessibilityLabel={t('capabilityNotice.dismissLabel')}
          accessibilityRole="button"
          activeOpacity={1}
          hasTVPreferredFocus
          onBlur={() => setFocused(false)}
          onFocus={() => setFocused(true)}
          onPress={onDismiss}
          ref={buttonRef}
          style={[styles.button, isFocused && focusStyles.control]}
          testID="capability-notice-ok">
          <Text style={styles.buttonLabel}>{t('common.ok')}</Text>
        </TouchableOpacity>
      </TVFocusGuideView>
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
  button: {
    alignSelf: 'flex-start',
    backgroundColor: colors.surface.control,
    borderColor: 'transparent',
    borderRadius: 5,
    borderWidth: FOCUS_BORDER_WIDTH,
    marginTop: 7,
    paddingHorizontal: 22 - FOCUS_BORDER_WIDTH,
    paddingVertical: 8 - FOCUS_BORDER_WIDTH,
  },
  buttonLabel: {
    color: colors.text.primary,
    fontSize: 12,
    fontWeight: '600',
  },
});
