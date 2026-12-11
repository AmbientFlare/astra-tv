import {
  encodePalette,
  normalizeColor,
} from '../src/screens/PlayerScreen/overlay/paletteCodec';

describe('player palette codec', () => {
  it('normalises every colour form to #RRGGBBAA', () => {
    expect(normalizeColor('#4cc9f0')).toBe('#4CC9F0FF');
    expect(normalizeColor('#4cc9f080')).toBe('#4CC9F080');
    expect(normalizeColor('#fff')).toBe('#FFFFFFFF');
    expect(normalizeColor('#f008')).toBe('#FF000088');
    expect(normalizeColor('rgb(10, 20, 30)')).toBe('#0A141EFF');
    expect(normalizeColor('rgba(255,255,255,0.24)')).toBe('#FFFFFF3D');
    expect(normalizeColor('rgba(0, 0, 0, 0.56)')).toBe('#0000008F');
    expect(normalizeColor('rgba(0 0 0 / 50%)')).toBe('#00000080');
  });

  it('clamps out-of-range channels and alpha', () => {
    expect(normalizeColor('rgba(300, -5, 0, 2)')).toBe('#FF0000FF');
  });

  it('rejects things that are not colours', () => {
    expect(normalizeColor('red')).toBeNull();
    expect(normalizeColor('#12')).toBeNull();
    expect(normalizeColor('rgb(1,2)')).toBeNull();
  });

  it('joins key=value pairs with semicolons', () => {
    expect(
      encodePalette({accent: '#4cc9f0', seekTrack: 'rgba(255,255,255,0.24)'}),
    ).toBe('accent=#4CC9F0FF;seekTrack=#FFFFFF3D');
  });

  it('passes plain numbers through unchanged', () => {
    expect(encodePalette({focusRingWidth: '1.5'})).toBe('focusRingWidth=1.5');
    expect(encodePalette({focusRingWidth: '2'})).toBe('focusRingWidth=2');
  });

  it('passes numeric sizes through as numbers', () => {
    expect(encodePalette({focusRingWidth: 1.5, accent: '#fff'})).toBe(
      'focusRingWidth=1.5;accent=#FFFFFFFF',
    );
    expect(encodePalette({bad: Number.NaN})).toBe('');
  });

  it('leaves out values it cannot read and unsafe keys', () => {
    expect(
      encodePalette({accent: 'blue', 'a;b': '#fff', ok: '#000'}),
    ).toBe('ok=#000000FF');
  });

  it('gives an empty string for an empty palette', () => {
    expect(encodePalette({})).toBe('');
  });
});
