/**
 * The native player views take their colours as one string,
 * `key=#RRGGBBAA;key=#RRGGBBAA;...`, so a theme change is one prop and C++
 * parses it once. Plain numbers (focusRingWidth, in dp) go through as they
 * are. A value that is neither a colour nor a number is left out, and the
 * native default for that key applies.
 */

const hex2 = (n: number) =>
  Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, '0')
    .toUpperCase();

const NUMBER = /^-?\d+(\.\d+)?$/;
const HEX = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const RGB =
  /^rgba?\(\s*(-?[\d.]+)\s*[, ]\s*(-?[\d.]+)\s*[, ]\s*(-?[\d.]+)\s*(?:[,/]\s*(-?[\d.]+)(%?)\s*)?\)$/i;

/** '#RRGGBBAA' for any colour the theme writes, or null if it is not one. */
export const normalizeColor = (value: string): string | null => {
  const text = value.trim();
  const hex = HEX.exec(text);
  if (hex) {
    const digits = hex[1].toUpperCase();
    if (digits.length === 3 || digits.length === 4) {
      const wide = digits
        .split('')
        .map((c) => c + c)
        .join('');
      return `#${wide}${wide.length === 6 ? 'FF' : ''}`;
    }
    return `#${digits}${digits.length === 6 ? 'FF' : ''}`;
  }
  const rgb = RGB.exec(text);
  if (rgb) {
    const [r, g, b] = [rgb[1], rgb[2], rgb[3]].map(Number);
    let alpha = rgb[4] === undefined ? 1 : Number(rgb[4]);
    if (rgb[5] === '%') {
      alpha /= 100;
    }
    if (![r, g, b, alpha].every(Number.isFinite)) {
      return null;
    }
    return `#${hex2(r)}${hex2(g)}${hex2(b)}${hex2(
      Math.max(0, Math.min(1, alpha)) * 255,
    )}`;
  }
  return null;
};

export const encodePalette = (p: Record<string, string | number>): string =>
  Object.entries(p)
    .flatMap(([key, value]) => {
      if (!/^[A-Za-z][A-Za-z0-9]*$/.test(key)) {
        return [];
      }
      // Sizes such as focusRingWidth arrive as numbers and pass through.
      if (typeof value === 'number') {
        return Number.isFinite(value) ? [`${key}=${value}`] : [];
      }
      if (typeof value !== 'string') {
        return [];
      }
      const trimmed = value.trim();
      const out = NUMBER.test(trimmed) ? trimmed : normalizeColor(trimmed);
      return out === null ? [] : [`${key}=${out}`];
    })
    .join(';');
