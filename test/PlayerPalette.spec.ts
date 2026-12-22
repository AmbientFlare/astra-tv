import {colors} from '../src/theme/colors';
import {FOCUS_BORDER_WIDTH} from '../src/theme/focus';
import {playerPalette} from '../src/screens/PlayerScreen/overlay/palette';

const COLOUR = /^(#[0-9a-fA-F]{6,8}|rgba\(\d+,\s*\d+,\s*\d+,\s*[\d.]+\))$/;

describe('playerPalette', () => {
  const palette = playerPalette(colors);

  it('is flat: colours are strings, the ring width is a number', () => {
    for (const [key, value] of Object.entries(palette)) {
      if (key === 'focusRingWidth') {
        expect(typeof value).toBe('number');
      } else {
        expect(typeof value).toBe('string');
        expect(value).toMatch(COLOUR);
      }
    }
  });

  it('takes the focus look from the app: focus fill, accent ring, 1.5 width', () => {
    expect(palette.focusFill).toBe(colors.surface.focus);
    expect(palette.focusRing).toBe(colors.border.focus);
    expect(palette.focusRingWidth).toBe(FOCUS_BORDER_WIDTH);
  });

  it('follows the active theme and accent', () => {
    const themed = playerPalette({
      ...colors,
      surface: {...colors.surface, control: '#123456', selected: '#abcdef'},
      fill: {...colors.fill, accent: '#10B981'},
    });
    expect(themed.rowSurface).toBe('#123456');
    expect(themed.rowSelected).toBe('#abcdef');
    expect(themed.accent).toBe('#10B981');
    expect(themed.seekPreview).toBe('#10B981');
  });

  it('keeps the pop-up panel look of the app, and the three scrim steps', () => {
    expect(palette.panelBackground).toBe(colors.surface.glass);
    expect([palette.scrimFar, palette.scrimMid, palette.scrimBand]).toEqual([
      colors.scrim.fadeFar,
      colors.scrim.fadeMid,
      colors.scrim.medium,
    ]);
  });

  it('colours the Instant and Reloads badges', () => {
    expect(palette.badgeInstantSurface).toBe(colors.surface.success);
    expect(palette.badgeInstantText).toBe(colors.text.success);
    expect(palette.badgeReloadSurface).toBe(colors.surface.danger);
    expect(palette.badgeReloadText).toBe(colors.text.error);
  });

  it('draws the seek bar from the track, played and preview colours', () => {
    expect(palette.seekTrack).toBe(colors.fill.track);
    expect(palette.seekPlayed).toBe(colors.text.primary);
    expect(palette.seekPreview).toBe(colors.fill.accent);
  });

  it("outlines the focused chapter card in Home's white", () => {
    expect(palette.cardOutline).toBe(colors.surface.pill);
    expect(palette.cardOutline.toLowerCase()).toBe('#ffffff');
  });
});
