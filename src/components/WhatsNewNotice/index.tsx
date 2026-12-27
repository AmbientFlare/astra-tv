import React, {useEffect, useRef, useState} from 'react';
import {StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';

import {
  CURRENT_NOTICE_ID,
  languageLines,
  NOTES_VERSION,
  releaseHighlights,
} from '../../config/releaseNotes';
import {t} from '../../i18n';
import {FOCUS_BORDER_WIDTH, colors, focusStyles} from '../../theme';

/**
 * Shown once for each set of release notes, then never again.
 * `AppStateConfig.acknowledgedNoticeId` stores the last id dismissed and
 * `CURRENT_NOTICE_ID` names the release the notes describe, so a patch that
 * keeps the notes stays quiet.
 */
export {CURRENT_NOTICE_ID};

export const noticeTitle = () => t('whatsNew.title', {version: NOTES_VERSION});

export const noticeBody = releaseHighlights;

export {languageLines};

interface WhatsNewNoticeProps {
  onDismiss: () => void;
}

export const WhatsNewNotice = ({onDismiss}: WhatsNewNoticeProps) => {
  const buttonRef = useRef<any>(null);
  const [isFocused, setFocused] = useState(false);

  // The notice appears after the screen behind it has already claimed focus,
  // and hasTVPreferredFocus alone did not take it back: the first centre press
  // went to the focused item underneath, navigating away instead of
  // dismissing. Request focus explicitly once mounted, matching TVTextInput.
  useEffect(() => {
    const timer = setTimeout(() => {
      buttonRef.current?.requestTVFocus?.();
    }, 120);
    return () => clearTimeout(timer);
  }, []);

  return (
    <View style={styles.backdrop} testID="whats-new-notice">
      <TVFocusGuideView
        autoFocus
        trapFocusDown
        trapFocusLeft
        trapFocusRight
        trapFocusUp
        style={styles.card}>
        <Text style={styles.title}>{noticeTitle()}</Text>
        {noticeBody().map((highlight) => (
          <Text key={highlight.slice(0, 24)} style={styles.body}>
            {`\u2022 ${highlight}`}
          </Text>
        ))}
        {languageLines().length > 0 ? (
          <View style={styles.languages} testID="whats-new-languages">
            {languageLines().map((line) => (
              <Text key={line.slice(0, 12)} style={styles.language}>
                {line}
              </Text>
            ))}
          </View>
        ) : null}
        <Text style={styles.signature}>— Levi</Text>
        <TouchableOpacity
          accessibilityLabel={t('whatsNew.dismissLabel')}
          accessibilityRole="button"
          activeOpacity={1}
          hasTVPreferredFocus
          onBlur={() => setFocused(false)}
          onFocus={() => setFocused(true)}
          onPress={onDismiss}
          ref={buttonRef}
          style={[styles.button, isFocused && focusStyles.control]}
          testID="whats-new-notice-ok">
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
  languages: {
    borderTopColor: colors.border.subtle,
    borderTopWidth: 0.5,
    marginBottom: 9,
    paddingTop: 8,
  },
  language: {
    color: colors.text.secondary,
    fontSize: 9,
    lineHeight: 13,
    marginBottom: 2,
  },
  signature: {
    color: colors.text.muted,
    fontSize: 11,
    marginBottom: 16,
  },
  button: {
    alignSelf: 'flex-start',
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
