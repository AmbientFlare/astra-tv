import React, {useEffect, useRef, useState} from 'react';
import {StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';

import {REVIEW_URL} from '../../config/app';
import {t} from '../../i18n';
import {QrCode} from '../QrCode';
import {FOCUS_BORDER_WIDTH, colors, focusStyles} from '../../theme';

interface ReviewCardProps {
  /** Done: the viewer rated, or does not want to be asked again. */
  onDone: () => void;
  /** Not now: ask once more later. */
  onLater: () => void;
}

/**
 * Asks for an Amazon Appstore rating, on Home after a video, at most twice
 * (see `shouldShowReviewCard`). Fire TV cannot type a review, so the QR code
 * opens the review form on the viewer's phone. The same words go to every
 * viewer: no satisfaction question first, so nobody is steered toward or away
 * from the store by what they think of Astra.
 */
export const ReviewCard = ({onDone, onLater}: ReviewCardProps) => {
  const laterRef = useRef<any>(null);
  const [focused, setFocused] = useState<'done' | 'later' | null>(null);

  // Same reason as WhatsNewNotice: the screen behind has already claimed
  // focus, so take it back explicitly once mounted.
  useEffect(() => {
    const timer = setTimeout(() => {
      laterRef.current?.requestTVFocus?.();
    }, 120);
    return () => clearTimeout(timer);
  }, []);

  return (
    <View style={styles.backdrop} testID="review-card">
      <TVFocusGuideView
        autoFocus
        trapFocusDown
        trapFocusLeft
        trapFocusRight
        trapFocusUp
        style={styles.card}>
        <View style={styles.text}>
          <Text style={styles.title}>{t('review.title')}</Text>
          <Text style={styles.body}>{t('review.body')}</Text>
          <Text style={styles.note}>{t('review.note')}</Text>
          <Text style={styles.signature}>— Levi</Text>
          <View style={styles.buttons}>
            <TouchableOpacity
              accessibilityRole="button"
              activeOpacity={1}
              hasTVPreferredFocus
              onBlur={() => setFocused(null)}
              onFocus={() => setFocused('later')}
              onPress={onLater}
              ref={laterRef}
              style={[styles.button, focused === 'later' && focusStyles.control]}
              testID="review-card-later">
              <Text style={styles.buttonLabel}>{t('review.later')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              activeOpacity={1}
              onBlur={() => setFocused(null)}
              onFocus={() => setFocused('done')}
              onPress={onDone}
              style={[
                styles.button,
                styles.buttonGap,
                focused === 'done' && focusStyles.control,
              ]}
              testID="review-card-done">
              <Text style={styles.buttonLabel}>{t('review.done')}</Text>
            </TouchableOpacity>
          </View>
        </View>
        <View style={styles.code}>
          <QrCode size={130} testID="review-card-qr" value={REVIEW_URL} />
          <Text style={styles.link}>{REVIEW_URL.replace('https://', '')}</Text>
        </View>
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
    alignItems: 'center',
    backgroundColor: colors.surface.sunken,
    borderColor: colors.border.subtle,
    borderRadius: 9,
    borderWidth: 0.5,
    flexDirection: 'row',
    maxWidth: 550,
    paddingHorizontal: 24,
    paddingVertical: 20,
  },
  text: {
    flex: 1,
    marginRight: 24,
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
  note: {
    color: colors.text.secondary,
    fontSize: 9,
    lineHeight: 13,
    marginBottom: 9,
  },
  signature: {
    color: colors.text.muted,
    fontSize: 11,
    marginBottom: 16,
  },
  button: {
    backgroundColor: colors.surface.control,
    borderColor: 'transparent',
    borderRadius: 5,
    borderWidth: FOCUS_BORDER_WIDTH,
    paddingHorizontal: 22 - FOCUS_BORDER_WIDTH,
    paddingVertical: 8 - FOCUS_BORDER_WIDTH,
  },
  buttons: {
    flexDirection: 'row',
  },
  buttonGap: {
    marginLeft: 12,
  },
  buttonLabel: {
    color: colors.text.primary,
    fontSize: 12,
    fontWeight: '600',
  },
  code: {
    alignItems: 'center',
  },
  link: {
    color: colors.text.secondary,
    fontSize: 9,
    marginTop: 6,
  },
});
