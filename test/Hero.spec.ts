import {heroEntry} from '../src/screens/HomeScreen/heroSession';
import {
  chooseHeroArt,
  heroLibraries,
  HERO_SIZE,
  loadHeroCandidates,
  pickHeroItems,
} from '../src/screens/HomeScreen/hero';
import {getRandomTitles} from '../src/services/jellyfin/itemCollections';
import type {
  JellyfinLibrary,
  JellyfinMediaItem,
} from '../src/services/jellyfin';
import type {ServerProfile} from '../src/services/storage';

jest.mock('../src/services/jellyfin/itemCollections', () => ({
  getRandomTitles: jest.fn(),
}));

const profile: ServerProfile = {
  id: 'sample-profile',
  name: 'Sample Server',
  serverType: 'jellyfin',
  serverUrl: 'https://example.test',
  userId: 'sample-user',
  accessToken: 'sample-token',
  lastUsed: 0,
};

const libraries: JellyfinLibrary[] = [
  {id: 'M', name: 'Films', type: 'movies'},
  {id: 'T', name: 'Shows', type: 'tvshows'},
  {id: 'A', name: 'Songs', type: 'music'},
  {id: 'B', name: 'Sets', type: 'boxsets'},
];

const titled = (id: string, art: Partial<JellyfinMediaItem> = {}) => ({
  id,
  name: id,
  type: 'Movie',
  backdropUrl: `https://example.test/${id}/backdrop`,
  ...art,
});

/** A small deterministic generator so the shuffle is repeatable. */
const seeded = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};

const pool = (prefix: string) =>
  Array.from({length: 10}, (_, i) => titled(`${prefix}${i}`));

beforeEach(() => jest.clearAllMocks());

describe('heroLibraries', () => {
  it('keeps visible movie and TV libraries with their item types', () => {
    expect(heroLibraries(libraries, [])).toEqual([
      {id: 'M', itemType: 'Movie'},
      {id: 'T', itemType: 'Series'},
    ]);
  });

  it('leaves out a hidden library', () => {
    expect(heroLibraries(libraries, ['M'])).toEqual([
      {id: 'T', itemType: 'Series'},
    ]);
  });
});

describe('pickHeroItems', () => {
  it('takes ten unique titles from across the pools', () => {
    const picked = pickHeroItems([pool('a'), pool('b'), pool('c')], seeded(7));
    const ids = picked.map(({id}) => id);
    expect(ids).toHaveLength(HERO_SIZE);
    expect(new Set(ids).size).toBe(HERO_SIZE);
    expect(new Set(ids.map((id) => id[0])).size).toBeGreaterThan(1);
  });

  it('returns what there is when fewer than ten titles exist', () => {
    expect(
      pickHeroItems([
        [titled('a'), titled('b')],
        [titled('c'), titled('d')],
      ]),
    ).toHaveLength(4);
  });

  it('returns nothing from nothing', () => {
    expect(pickHeroItems([])).toEqual([]);
  });

  it('drops repeats and titles with no art', () => {
    const bare = {id: 'bare', name: 'bare', type: 'Movie'};
    const ids = pickHeroItems([[titled('x'), bare], [titled('x')]]).map(
      ({id}) => id,
    );
    expect(ids).toEqual(['x']);
  });
});

describe('chooseHeroArt', () => {
  const poster =
    'https://example.test/Items/p/Images/Primary?fillWidth=360&quality=90';

  it('prefers fan art', () => {
    expect(
      chooseHeroArt(titled('a', {thumbUrl: 'thumb', imageUrl: poster})),
    ).toEqual({kind: 'cover', url: 'https://example.test/a/backdrop'});
  });

  it('uses the Thumb image when there is no fan art', () => {
    expect(
      chooseHeroArt(
        titled('a', {
          backdropUrl: undefined,
          thumbUrl: 'thumb',
          imageUrl: poster,
        }),
      ),
    ).toEqual({kind: 'cover', url: 'thumb'});
  });

  it('covers with a wide Primary image, 1.3 included', () => {
    for (const ratio of [1.78, 1.3]) {
      expect(
        chooseHeroArt(
          titled('a', {
            backdropUrl: undefined,
            imageUrl: poster,
            primaryImageAspectRatio: ratio,
          }),
        )?.kind,
      ).toBe('cover');
    }
  });

  it('shows a tall poster whole on a blurred fill from a small copy', () => {
    const art = chooseHeroArt(
      titled('a', {
        backdropUrl: undefined,
        imageUrl: poster,
        primaryImageAspectRatio: 0.67,
      }),
    );
    expect(art?.kind).toBe('posterOnBlur');
    expect(art && art.kind === 'posterOnBlur' && art.fillUrl).toContain(
      'fillWidth=96',
    );
  });

  it('has nothing to show without any art', () => {
    expect(chooseHeroArt({id: 'a', name: 'a', type: 'Movie'})).toBeNull();
  });
});

describe('loadHeroCandidates', () => {
  it('keeps the other library when one request fails', async () => {
    jest
      .mocked(getRandomTitles)
      .mockImplementation(async (_u, _t, _id, parentId) => {
        if (parentId === 'M') {
          throw new Error('timeout');
        }
        return [titled('show')];
      });
    const picked = await loadHeroCandidates(profile, libraries, []);
    expect(picked.map(({id}) => id)).toEqual(['show']);
    expect(jest.mocked(getRandomTitles).mock.calls.map((c) => c[4])).toEqual([
      'Movie',
      'Series',
    ]);
  });

  it('asks nothing when no library is eligible', async () => {
    await expect(
      loadHeroCandidates(profile, libraries, ['M', 'T']),
    ).resolves.toEqual([]);
    expect(getRandomTitles).not.toHaveBeenCalled();
  });
});

it('retries a failed hero on return and caches a successful empty result', async () => {
  const fetch = getRandomTitles as jest.Mock;
  const load = () => loadHeroCandidates(profile, libraries, []);
  const entry = () => heroEntry(profile, 'same', load);
  fetch.mockRejectedValue(new Error('offline'));
  expect(await entry().promise).toEqual([]);
  fetch.mockResolvedValue(pool('recovered'));
  expect((await entry().promise).length).toBeGreaterThan(0);
  const empty = jest.fn(async () => []);
  await heroEntry(profile, 'empty', empty).promise;
  await heroEntry(profile, 'empty', empty).promise;
  expect(empty).toHaveBeenCalledTimes(1);
});
