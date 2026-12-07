import {toHeroStageItem} from '../src/screens/HomeScreen/heroItem';
import type {JellyfinMediaItem} from '../src/services/jellyfin/types';

const TICKS_PER_MINUTE = 600_000_000;

const film: JellyfinMediaItem = {
  id: 'f1',
  name: 'Sample Film',
  type: 'Movie',
  genres: ['Drama', 'Mystery', 'Thriller'],
  productionYear: 2019,
  runTimeTicks: 134 * TICKS_PER_MINUTE,
  officialRating: 'PG-13',
  communityRating: 7.8,
  overview: 'Invented synopsis.',
  logoUrl: 'https://x/Items/f1/Images/Logo',
};

const cover = {
  kind: 'cover' as const,
  url: 'https://x/Items/f1/Images/Backdrop/0',
};
const page = {index: 2, count: 10};

describe('toHeroStageItem', () => {
  it('builds the facts line for a movie', () => {
    const stage = toHeroStageItem(film, cover, page);
    expect(stage).toMatchObject({
      id: 'f1',
      title: 'Sample Film',
      logoUrl: 'https://x/Items/f1/Images/Logo',
      facts: 'Drama, Mystery · 2019 · 2h 14m · PG-13 · ★ 7.8',
      synopsis: 'Invented synopsis.',
      artKind: 'cover',
      backdropUrl: 'https://x/Items/f1/Images/Backdrop/0',
      pageIndex: 2,
      pageCount: 10,
      badges: [],
      spoilerMasked: false,
    });
    expect(stage.fillUrl).toBeUndefined();
  });

  it('shows the season count in place of a runtime for a series', () => {
    const show: JellyfinMediaItem = {
      id: 's1',
      name: 'Sample Show',
      type: 'Series',
      genres: ['Comedy'],
      productionYear: 2020,
      runTimeTicks: 22 * TICKS_PER_MINUTE,
      childCount: 3,
      officialRating: 'TV-14',
    };
    expect(toHeroStageItem(show, cover, page).facts).toBe(
      'Comedy · 2020 · 3 Seasons · TV-14',
    );
  });

  it('skips missing parts without stray separators', () => {
    const bare: JellyfinMediaItem = {id: 'b', name: 'Bare', type: 'Movie'};
    const stage = toHeroStageItem(bare, cover, page);
    expect(stage.facts).toBe('');
    expect(JSON.stringify(stage)).not.toContain('undefined');
    const partial = toHeroStageItem(
      {...bare, productionYear: 2001, communityRating: 6.5},
      cover,
      page,
    );
    expect(partial.facts).toBe('2001 · ★ 6.5');
  });

  it('passes the blurred fill for poster-only art', () => {
    const stage = toHeroStageItem(
      film,
      {
        kind: 'posterOnBlur',
        url: 'https://x/Items/f1/Images/Primary?fillWidth=540',
        fillUrl: 'https://x/Items/f1/Images/Primary?fillWidth=96',
      },
      page,
    );
    expect(stage).toMatchObject({
      artKind: 'posterOnBlur',
      backdropUrl: 'https://x/Items/f1/Images/Primary?fillWidth=540',
      fillUrl: 'https://x/Items/f1/Images/Primary?fillWidth=96',
    });
  });
});
