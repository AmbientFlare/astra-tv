import {AsyncStorage} from '@amazon-devices/react-native-kepler';
import {readVersionPick, writeVersionPick} from '../src/services/storage';

jest.mock('@amazon-devices/react-native-kepler', () => {
  const store = new Map<string, string>();

  return {
    AsyncStorage: {
      getItem: jest.fn(async (key: string) => store.get(key) ?? null),
      removeItem: jest.fn(async (key: string) => {
        store.delete(key);
      }),
      setItem: jest.fn(async (key: string, value: string) => {
        store.set(key, value);
      }),
    },
  };
});

const KEY = 'astra.versionPicks.v1';

beforeEach(async () => {
  await AsyncStorage.removeItem(KEY);
  jest.restoreAllMocks();
});

describe('remembered version per title', () => {
  it('writes then reads a pick', async () => {
    await writeVersionPick('title-1', 'source-a');
    expect(await readVersionPick('title-1')).toBe('source-a');
    expect(await readVersionPick('title-2')).toBeUndefined();
  });

  it('a newer pick for the same title replaces the old one', async () => {
    await writeVersionPick('title-1', 'source-a');
    await writeVersionPick('title-1', 'source-b');
    expect(await readVersionPick('title-1')).toBe('source-b');
  });

  it('keeps only the 200 newest titles', async () => {
    let now = 1000;
    jest.spyOn(Date, 'now').mockImplementation(() => now++);
    for (let i = 0; i <= 200; i++) {
      await writeVersionPick(`title-${i}`, `source-${i}`);
    }
    expect(await readVersionPick('title-0')).toBeUndefined();
    expect(await readVersionPick('title-1')).toBe('source-1');
    expect(await readVersionPick('title-200')).toBe('source-200');
  });

  it('a corrupt stored value reads as no pick', async () => {
    await AsyncStorage.setItem(KEY, '{not json');
    expect(await readVersionPick('title-1')).toBeUndefined();
  });
});
