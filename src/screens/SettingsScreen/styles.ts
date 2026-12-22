import {StyleSheet} from 'react-native';
import {colors} from '../../theme';

/** Styles shared by the settings pages and their rows. */
export const styles = StyleSheet.create({
  nativeScreen: {flex: 1, backgroundColor: colors.surface.screen},
  nativeContent: {flex: 1},
  telemetryText: {color: colors.text.primary, fontSize: 11},
  telemetryInput: {
    color: colors.text.primary,
    borderColor: colors.border.control,
    borderWidth: 0.5,
    padding: 8,
    fontSize: 12,
  },
  screen: {
    flex: 1,
    backgroundColor: colors.surface.screen,
    paddingHorizontal: 42,
    paddingTop: 30,
  },
  title: {
    color: colors.text.primary,
    fontSize: 29,
    fontWeight: '800',
  },
  subtitle: {
    color: colors.text.muted,
    fontSize: 14,
    marginTop: 4,
  },
  group: {
    marginTop: 18,
    width: 480,
  },
  // 1920 less the screen's side padding.
  wideGroup: {
    marginTop: 18,
    width: 876,
  },
  groupTitle: {
    color: colors.text.primary,
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 6,
    marginTop: 7,
  },
  menuRow: {
    minHeight: 39,
    borderRadius: 4,
    backgroundColor: colors.surface.card,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
    paddingHorizontal: 9,
  },
  track: {
    width: 25,
    height: 13,
    borderRadius: 7,
    backgroundColor: colors.border.control,
    padding: 2,
    marginRight: 9,
  },
  trackOn: {alignItems: 'flex-end', backgroundColor: colors.fill.accent},
  knob: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: colors.text.primary,
  },
  rowCopy: {
    flex: 1,
  },
  rowText: {
    color: colors.text.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  rowValue: {
    color: colors.text.secondary,
    fontSize: 10,
    marginTop: 2,
  },
  description: {
    color: colors.text.secondary,
    fontSize: 11,
    marginBottom: 9,
  },
  statusLines: {
    gap: 2,
  },
  statusLine: {
    marginTop: 0,
  },
  subtitlePreview: {
    alignItems: 'center',
    backgroundColor: colors.surface.subtitlePreview,
    borderRadius: 4,
    justifyContent: 'center',
    marginBottom: 11,
    minHeight: 60,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  infoText: {
    color: colors.text.muted,
    fontSize: 9.5,
    fontStyle: 'italic',
    marginTop: -3,
    opacity: 0.76,
  },
  backButton: {
    width: 60,
    height: 25,
    borderRadius: 4,
    backgroundColor: colors.surface.control,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 9,
  },
  backText: {
    color: colors.text.primary,
    fontSize: 10,
    fontWeight: '700',
  },
  confirmOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    backgroundColor: colors.scrim.strong,
    justifyContent: 'center',
  },
  confirmDialog: {
    width: 310,
    borderRadius: 4,
    backgroundColor: colors.surface.sunken,
    borderColor: colors.border.subtle,
    borderWidth: 1,
    padding: 17,
  },
  confirmTitle: {
    color: colors.text.primary,
    fontSize: 17,
    fontWeight: '800',
  },
  confirmBody: {
    color: colors.text.secondary,
    fontSize: 11,
    lineHeight: 15,
    marginTop: 7,
  },
  confirmActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 13,
  },
  confirmButton: {
    alignItems: 'center',
    backgroundColor: colors.surface.control,
    borderRadius: 4,
    height: 28,
    justifyContent: 'center',
    minWidth: 75,
  },
  dangerButton: {
    backgroundColor: colors.surface.danger,
  },
});
