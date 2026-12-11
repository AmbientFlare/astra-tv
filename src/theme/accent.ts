import type {AccentColorId} from '../services/storage/appearance';
import {colors} from './colors';

/**
 * The accent the viewer picks in Settings. It sets the accent and focus
 * colours on top of whichever background theme is in use.
 */
export const ACCENT_COLORS: Record<AccentColorId, string> = {
  jellyfin_blue: '#00A4DC',
  astra_violet: '#7B61FF',
  emerald: '#10B981',
  amber: '#F5A623',
};

const DEFAULT_ACCENT: AccentColorId = 'astra_violet';
let current: AccentColorId = DEFAULT_ACCENT;

/** The accent as a hex string, for native components. */
export const accentHex = (id: AccentColorId): string =>
  ACCENT_COLORS[id] ?? ACCENT_COLORS[DEFAULT_ACCENT];

/** Mixes a #RRGGBB colour `amount` of the way toward white. */
const towardWhite = (hex: string, amount: number): string =>
  '#' +
  [1, 3, 5]
    .map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16);
      return Math.round(c + (255 - c) * amount)
        .toString(16)
        .padStart(2, '0');
    })
    .join('')
    .toUpperCase();

/** The accent applied last, re-applied after a theme resets the palette. */
export const appliedAccent = () => current;

export const applyAccent = (id: AccentColorId) => {
  current = ACCENT_COLORS[id] ? id : DEFAULT_ACCENT;
  const hex = accentHex(current);
  colors.text.accent = hex;
  colors.text.accentSoft = towardWhite(hex, 0.35);
  colors.fill.accent = hex;
  colors.border.focus = hex;
};
