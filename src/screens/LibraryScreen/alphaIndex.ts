export const ALPHA_KEYS = ['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'] as const;

export type AlphaKey = (typeof ALPHA_KEYS)[number];
export type AlphaOffsets = Record<AlphaKey, number>;

const rawCounts = new WeakMap<
  AlphaOffsets,
  {total: number; starts: number[]}
>();

/** Fetch cumulative title counts before each letter, then turn them into item offsets. */
export const fetchAlphaOffsets = async (
  count: (nameLessThan: string) => Promise<number>,
  total: number,
): Promise<AlphaOffsets> => {
  const offsets = {} as AlphaOffsets;
  if (total <= 0) {
    ALPHA_KEYS.forEach((key) => {
      offsets[key] = 0;
    });
    rawCounts.set(offsets, {total: 0, starts: ALPHA_KEYS.map(() => 0)});
    return offsets;
  }

  const keys = ALPHA_KEYS.slice(1);
  const values = new Array<number>(keys.length);
  let cursor = 0;
  await Promise.all(
    Array.from({length: 4}, async () => {
      while (cursor < keys.length) {
        const index = cursor++;
        values[index] = await count(keys[index]);
      }
    }),
  );
  let runningMax = 0;
  const starts = [0];
  offsets['#'] = 0;
  keys.forEach((key, index) => {
    const value = Number.isFinite(values[index])
      ? Math.max(values[index], 0)
      : runningMax;
    runningMax = Math.max(runningMax, value);
    starts.push(runningMax);
    offsets[key] = Math.min(total - 1, runningMax);
  });
  rawCounts.set(offsets, {total, starts});
  return offsets;
};

/** The letter a title files under: its first letter, or # for anything else. */
export const letterOfName = (name: string): AlphaKey => {
  const first = name.trim().charAt(0).toUpperCase();
  return first >= 'A' && first <= 'Z' ? (first as AlphaKey) : '#';
};

/**
 * Where a letter starts in the list. The offsets count from A; a list that
 * runs Z to A starts the letter where its last title sits counted from the
 * top.
 */
export const letterOffset = (
  offsets: AlphaOffsets,
  letter: AlphaKey,
  descending = false,
): number => {
  const raw = rawCounts.get(offsets);
  if (!descending || !raw) {
    return offsets[letter];
  }
  const end = raw.starts[ALPHA_KEYS.indexOf(letter) + 1] ?? raw.total;
  return Math.max(0, Math.min(raw.total - end, raw.total - 1));
};

export const letterForIndex = (
  offsets: AlphaOffsets,
  index: number,
  descending = false,
): AlphaKey => {
  const raw = rawCounts.get(offsets);
  // Counted from the top of a Z to A list, the position is from the end.
  const clampedIndex = Math.max(
    0,
    descending && raw ? raw.total - 1 - index : index,
  );
  if (raw) {
    const itemIndex = Math.min(clampedIndex, Math.max(raw.total - 1, 0));
    for (let bucket = 0; bucket < ALPHA_KEYS.length; bucket += 1) {
      const start = raw.starts[bucket];
      const end = raw.starts[bucket + 1] ?? raw.total;
      if (start < end && itemIndex >= start && itemIndex < end) {
        return ALPHA_KEYS[bucket];
      }
    }
    return '#';
  }

  let selected: AlphaKey = '#';
  for (const key of ALPHA_KEYS)
    if (offsets[key] <= clampedIndex) selected = key;
  return selected;
};
