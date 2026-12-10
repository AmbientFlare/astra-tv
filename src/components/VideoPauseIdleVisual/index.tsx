import React, {useEffect, useRef, useState} from 'react';
import {Animated, Image, StyleSheet, Text, View} from 'react-native';
import {useTVEventHandler} from '@amazon-devices/react-native-kepler';
import {AUDIO_IDLE_DELAY_MS} from '../AudioIdleVisual';
import {t} from '../../i18n';
import {sizedImageUrl} from '../../services/jellyfin/imageSize';
import {colors} from '../../theme';

const ART_SIZE = 195;

interface VideoPauseIdleVisualProps {
  artworkUrl?: string;
  paused: boolean;
  title: string;
}

/** Burn-in protection shown when a movie or episode remains paused. */
export const VideoPauseIdleVisual = ({
  artworkUrl,
  paused,
  title,
}: VideoPauseIdleVisualProps) => {
  const [visible, setVisible] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const driftX = useRef(new Animated.Value(-22.5)).current;
  const driftY = useRef(new Animated.Value(-12)).current;

  const clearTimer = () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  };

  const armTimer = () => {
    clearTimer();
    if (paused) {
      timer.current = setTimeout(() => setVisible(true), AUDIO_IDLE_DELAY_MS);
    }
  };

  useEffect(() => {
    setVisible(false);
    armTimer();
    return clearTimer;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paused]);

  useTVEventHandler(() => {
    setVisible(false);
    armTimer();
  });

  useEffect(() => {
    if (!visible) {
      return;
    }

    const animation = Animated.loop(
      Animated.sequence([
        Animated.parallel([
          Animated.timing(driftX, {
            duration: 14000,
            toValue: 22.5,
            useNativeDriver: true,
          }),
          Animated.timing(driftY, {
            duration: 14000,
            toValue: 12,
            useNativeDriver: true,
          }),
        ]),
        Animated.parallel([
          Animated.timing(driftX, {
            duration: 14000,
            toValue: -22.5,
            useNativeDriver: true,
          }),
          Animated.timing(driftY, {
            duration: 14000,
            toValue: -12,
            useNativeDriver: true,
          }),
        ]),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [driftX, driftY, visible]);

  if (!visible || !paused) {
    return null;
  }

  return (
    <View
      pointerEvents="none"
      style={styles.overlay}
      testID="video-pause-idle-visual">
      <Animated.View
        style={{transform: [{translateX: driftX}, {translateY: driftY}]}}>
        {artworkUrl ? (
          <Image
            source={{uri: sizedImageUrl(artworkUrl, ART_SIZE)}}
            style={styles.art}
          />
        ) : (
          <View style={[styles.art, styles.placeholder]}>
            <Text style={styles.mark}>ASTRA</Text>
          </View>
        )}
      </Animated.View>
      <Text numberOfLines={1} style={styles.title}>
        {t('idle.pausedTitle', {title})}
      </Text>
      <Text style={styles.hint}>{t('idle.pressAnyButton')}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    alignItems: 'center',
    backgroundColor: colors.scrim.idle,
    bottom: 0,
    justifyContent: 'center',
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
    zIndex: 1200,
  },
  art: {borderRadius: 9, height: ART_SIZE, width: ART_SIZE},
  placeholder: {
    alignItems: 'center',
    backgroundColor: colors.surface.sunken,
    justifyContent: 'center',
  },
  mark: {color: colors.text.accent, fontSize: 22, fontWeight: '900'},
  title: {
    color: colors.text.body,
    fontSize: 14,
    fontWeight: '700',
    marginTop: 21,
    maxWidth: 410,
  },
  hint: {color: colors.text.faint, fontSize: 8, marginTop: 5},
});
