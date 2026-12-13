import {
  ALPHA_KEYS,
  fetchAlphaOffsets,
  letterForIndex,
} from '../src/screens/LibraryScreen/alphaIndex';

describe('alpha index', () => {
  it('builds monotonic, clamped offsets and handles an empty library', async () => {
    const counts: Record<string, number> = {A: 3, B: 3, C: 10, D: 8};
    const offsets = await fetchAlphaOffsets(
      async (name) => counts[name] ?? 50,
      50,
    );
    expect(ALPHA_KEYS).toHaveLength(27);
    expect(offsets['#']).toBe(0);
    expect(offsets.A).toBe(offsets.B); // equal counts represent an empty bucket
    expect(offsets.D).toBeGreaterThanOrEqual(offsets.C);
    expect(Math.max(...Object.values(offsets))).toBeLessThanOrEqual(49);
    expect(
      new Set(Object.values(await fetchAlphaOffsets(async () => 0, 0))),
    ).toEqual(new Set([0]));
  });

  it('maps item positions to their last matching bucket boundary', async () => {
    const offsets = await fetchAlphaOffsets(
      async (name) => ({A: 3, B: 3, C: 10, Z: 49}[name] ?? 49),
      50,
    );
    expect(letterForIndex(offsets, 0)).toBe('#');
    expect(letterForIndex(offsets, 3)).toBe('B');
    expect(letterForIndex(offsets, 49)).toBe('Z');
  });
});
