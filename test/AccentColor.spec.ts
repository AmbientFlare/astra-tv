import {colors} from '../src/theme/colors';
import {accentHex, applyAccent} from '../src/theme/accent';
import {applyTheme} from '../src/theme/themes';

describe('accent colour', () => {
  afterEach(() => {
    applyAccent('astra_violet');
    applyTheme('midnight');
  });

  it('sets the accent, its soft tint and the focus colour', () => {
    applyAccent('astra_violet');
    expect(colors.fill.accent).toBe('#7B61FF');
    expect(colors.text.accent).toBe('#7B61FF');
    expect(colors.border.focus).toBe('#7B61FF');
    // 35% of the way to white.
    expect(colors.text.accentSoft).toBe('#A998FF');
  });

  it('is independent of the background theme', () => {
    applyTheme('midnight');
    const midnightScreen = colors.surface.screen;
    applyTheme('ember');
    applyAccent('jellyfin_blue');
    expect(colors.fill.accent).toBe('#00A4DC');
    expect(colors.surface.screen).not.toBe(midnightScreen);
  });

  it('survives a theme change', () => {
    applyAccent('emerald');
    applyTheme('black');
    expect(colors.fill.accent).toBe(accentHex('emerald'));
  });

  it('gives the hex for native components', () => {
    expect(accentHex('amber')).toBe('#F5A623');
    expect(accentHex('emerald')).toBe('#10B981');
  });
});
