import {
  ALPHA_KEYS,
  fetchAlphaOffsets,
  letterForIndex,
  letterOffset,
  letterOfName,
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

  describe('when the list runs Z to A', () => {
    // 10 titles: two before A, three in A, none in B to Y, five in Z.
    const build = () =>
      fetchAlphaOffsets(
        async (name) => (name < 'B' ? (name === 'A' ? 2 : 0) : 5),
        10,
      );

    it('starts a letter where its last title sits from the top', async () => {
      const offsets = await build();
      expect(letterOffset(offsets, 'A', false)).toBe(2);
      expect(letterOffset(offsets, 'A', true)).toBe(5);
      expect(letterOffset(offsets, '#', true)).toBe(8);
    });

    it('finds the letter from the position counted from the top', async () => {
      const offsets = await build();
      expect(letterForIndex(offsets, 9, true)).toBe('#');
      expect(letterForIndex(offsets, 6, true)).toBe('A');
    });
  });

  it('takes the letter of a title, or # for anything else', () => {
    expect(letterOfName('dune')).toBe('D');
    expect(letterOfName('9 Lives')).toBe('#');
    expect(letterOfName('')).toBe('#');
  });
});
