import {StyleSheet} from 'react-native';
import {colors} from '../../theme';

export const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.surface.black,
  },
  videoSurface: {
    ...StyleSheet.absoluteFillObject,
  },
  decoderWarning: {
    position: 'absolute',
    top: 24,
    left: 36,
    right: 36,
    backgroundColor: colors.scrim.strong,
    borderRadius: 5,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  decoderWarningText: {
    color: colors.text.warning,
    fontSize: 12,
    textAlign: 'center',
  },
  // Kept clear of the Stats for Nerds panel in the top right corner.
  progressTrack: {
    height: 3,
    borderRadius: 1.5,
    backgroundColor: colors.fill.track,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.fill.accent,
  },
  // As wide as the played part, so the thumb at its end marks the position.
});
