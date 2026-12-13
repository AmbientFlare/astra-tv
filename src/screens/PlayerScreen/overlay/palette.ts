import type {Palette} from '../../../theme/colors';
import {FOCUS_BORDER_WIDTH} from '../../../theme/focus';

/**
 * Every colour the native player views draw, as one flat object they take in a
 * `palette` prop. Nothing is hard-coded in C++, so the player follows the
 * theme and accent exactly as Home and Settings do. Build it from the live
 * `colors` at render time (a theme is written into `colors` before any screen
 * loads, so a snapshot taken then is right for the whole run).
 *
 * Choices, by what the app already does:
 * - Panels (Menu pop-up, prompt cards) use `surface.glass`, the dark glass that
 *   GlassPanel, ConfirmDialog and the version picker sit on. Today's pop-up
 *   used `scrim.panel`; glass is what the rest of the app's pop-ups use.
 * - Rows and buttons rest on `surface.control`, the selected row on
 *   `surface.selected`, the same pair Settings rows use.
 * - Focus is the look from theme/focus.ts for a control: `surface.focus` fill
 *   with a `border.focus` (accent) ring, 1.5 dp wide. It never changes a size.
 * - Headings keep today's `text.accentSoft`, the stream line `text.success`,
 *   and the Instant / Reloads badges the success and danger surfaces and text
 *   they have today.
 * - The three scrim steps are `scrim.fadeFar`, `fadeMid` and `medium`, the
 *   stepped gradient the controls draw under the text today; `strong` dims the
 *   page behind a prompt card and `heavy` backs the startup and connection
 *   panels, as today.
 * - The seek track is `fill.track`. The played part is white (`text.primary`)
 *   and the pending-seek preview the accent (`fill.accent`), so the preview
 *   stands out from what has played. (Today the played part is the accent.)
 * - The focused chapter card wears Home's card outline, which AstraCardArt
 *   draws plain white in every theme: `surface.pill`, the white that marks
 *   focus in pop-ups, which no theme changes.
 */
export interface PlayerPalette {
  panelBackground: string;
  rowSurface: string;
  rowSelected: string;
  focusFill: string;
  focusRing: string;
  focusRingWidth: number;
  radioRing: string;
  radioRingSelected: string;
  radioDot: string;
  textPrimary: string;
  textBody: string;
  textSecondary: string;
  textOnAccent: string;
  accent: string;
  headingAccent: string;
  streamInfo: string;
  badgeInstantSurface: string;
  badgeInstantText: string;
  badgeReloadSurface: string;
  badgeReloadText: string;
  scrimFar: string;
  scrimMid: string;
  scrimBand: string;
  scrimDim: string;
  scrimBackdrop: string;
  seekTrack: string;
  seekPlayed: string;
  seekPreview: string;
  chapterTick: string;
  thumbPlaceholder: string;
  cardOutline: string;
}

export const playerPalette = (colors: Palette): PlayerPalette => ({
  panelBackground: colors.surface.glass,
  rowSurface: colors.surface.control,
  rowSelected: colors.surface.selected,
  focusFill: colors.surface.focus,
  focusRing: colors.border.focus,
  focusRingWidth: FOCUS_BORDER_WIDTH,
  radioRing: colors.border.control,
  radioRingSelected: colors.border.focus,
  radioDot: colors.fill.accent,
  textPrimary: colors.text.primary,
  textBody: colors.text.body,
  textSecondary: colors.text.secondary,
  textOnAccent: colors.text.onAccent,
  accent: colors.fill.accent,
  headingAccent: colors.text.accentSoft,
  streamInfo: colors.text.success,
  badgeInstantSurface: colors.surface.success,
  badgeInstantText: colors.text.success,
  badgeReloadSurface: colors.surface.danger,
  badgeReloadText: colors.text.error,
  scrimFar: colors.scrim.fadeFar,
  scrimMid: colors.scrim.fadeMid,
  scrimBand: colors.scrim.medium,
  scrimDim: colors.scrim.strong,
  scrimBackdrop: colors.scrim.heavy,
  seekTrack: colors.fill.track,
  seekPlayed: colors.text.primary,
  seekPreview: colors.fill.accent,
  chapterTick: colors.border.hairline,
  thumbPlaceholder: colors.surface.card,
  cardOutline: colors.surface.pill,
});
