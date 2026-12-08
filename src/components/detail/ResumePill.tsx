import React, {useState} from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {t} from '../../i18n';
import {audioIdleGate} from '../../services/audioIdleGate';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import {colors} from '../../theme';
import {formatRuntimeShort} from '../../utils/duration';

interface ResumePillProps {
  item: Pick<JellyfinMediaItem, 'runTimeTicks' | 'resumePositionTicks'>;
  onPress(): void;
  focusRef?: React.Ref<View>;
  preferredFocus?: boolean;
  /** Replaces the "Resume" / "Play" word, e.g. "Resume S2 · E5". */
  label?: string;
  onFocus?(): void;
}

/** Play, or Resume with the time left and a bar showing how far in it is. */
export const ResumePill = ({
  item,
  onPress,
  focusRef,
  preferredFocus,
  label,
  onFocus,
}: ResumePillProps) => {
  const [focused, setFocused] = useState(false);
  const resumeTicks = item.resumePositionTicks ?? 0;
  const resuming = resumeTicks > 0;
  const runTicks = item.runTimeTicks ?? 0;
  const left = resuming
    ? formatRuntimeShort(Math.max(0, runTicks - resumeTicks))
    : '';
  const progress =
    resuming && runTicks > 0 ? Math.min(1, resumeTicks / runTicks) : undefined;
  const text = [styles.text, focused ? styles.textFocused : null];
  return (
    <Pressable
      ref={focusRef}
      accessibilityRole="button"
      hasTVPreferredFocus={preferredFocus}
      onBlur={() => setFocused(false)}
      onFocus={() => {
        setFocused(true);
        onFocus?.();
      }}
      onPress={() => {
        if (!audioIdleGate.consumeInput()) {
          onPress();
        }
      }}
      style={[styles.pill, focused ? styles.pillFocused : null]}
      testID="resume-pill">
      <View style={styles.labels}>
        <Text style={text}>
          {label ?? (resuming ? t('detail.resume') : t('poster.play'))}
        </Text>
        {left ? (
          <Text style={[text, styles.time]}>
            {t('home.timeLeft', {time: left})}
          </Text>
        ) : null}
      </View>
      {progress !== undefined ? (
        <View style={styles.track} testID="resume-progress">
          <View
            style={[styles.fill, {width: `${Math.round(progress * 100)}%`}]}
            testID="resume-progress-fill"
          />
        </View>
      ) : null}
    </Pressable>
  );
};

const styles = StyleSheet.create({
  pill: {
    alignSelf: 'flex-start',
    backgroundColor: colors.fill.track,
    borderRadius: 28,
    gap: 6,
    justifyContent: 'center',
    minHeight: 56,
    minWidth: 160,
    paddingHorizontal: 28,
    paddingVertical: 10,
  },
  pillFocused: {backgroundColor: colors.surface.pill},
  labels: {alignItems: 'center', flexDirection: 'row', gap: 12},
  text: {color: colors.text.primary, fontSize: 22, fontWeight: '700'},
  textFocused: {color: colors.text.onAccent},
  time: {fontWeight: '400'},
  track: {
    backgroundColor: colors.fill.track,
    borderRadius: 2,
    height: 4,
    overflow: 'hidden',
  },
  fill: {backgroundColor: colors.fill.accent, height: 4},
});
