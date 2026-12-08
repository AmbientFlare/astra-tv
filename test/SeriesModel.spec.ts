import {
  castForEpisode,
  episodeInfoParts,
  episodeLabel,
  pickRandom,
  seasonBadge,
  seriesInfoParts,
  shuffled,
} from '../src/screens/SeriesScreen/seriesModel';
import {endsAt} from '../src/components/detail/infoLine';
import {getLocaleTag} from '../src/i18n';
import type {JellyfinMediaItem} from '../src/services/jellyfin/types';
import {TICKS_PER_SECOND} from '../src/utils/duration';

const item = (extra: Partial<JellyfinMediaItem> = {}): JellyfinMediaItem => ({
  id: 'x',
  name: 'Test',
  type: 'Season',
  ...extra,
});

describe('seasonBadge', () => {
  it('fully watched season shows done', () => {
    expect(seasonBadge(item({isPlayed: true, unplayedItemCount: 0}))).toEqual({
      kind: 'done',
    });
  });

  it('season with 4 unplayed shows 4', () => {
    expect(seasonBadge(item({unplayedItemCount: 4}))).toEqual({
      kind: 'count',
      count: 4,
    });
  });

  it('shows nothing otherwise', () => {
    expect(seasonBadge(item({unplayedItemCount: 0}))).toBeNull();
    expect(seasonBadge(item())).toBeNull();
  });
});

describe('seriesInfoParts', () => {
  it('ended series shows a year range', () => {
    expect(
      seriesInfoParts(
        item({
          type: 'Series',
          productionYear: 2015,
          status: 'Ended',
          endDate: '2019-05-01T00:00:00.0000000Z',
          officialRating: 'TV-14',
        }),
        3,
      ),
    ).toEqual(['2015–2019', '3 seasons', 'TV-14']);
  });

  it('continuing series shows an open range', () => {
    expect(
      seriesInfoParts(item({productionYear: 2015, status: 'Continuing'}), 1),
    ).toEqual(['2015–', '1 season']);
  });

  it('shows the production year alone when nothing else is known', () => {
    expect(seriesInfoParts(item({productionYear: 2015}), 2)).toEqual([
      '2015',
      '2 seasons',
    ]);
  });
});

describe('episode labels', () => {
  it('numbers season and episode', () => {
    expect(episodeLabel(item({parentIndexNumber: 2, indexNumber: 6}))).toBe(
      'SEASON 2 · EPISODE 6',
    );
  });

  it('special shows SPECIAL', () => {
    expect(episodeLabel(item({parentIndexNumber: 0, indexNumber: 1}))).toBe(
      'SPECIAL',
    );
  });
});

describe('episodeInfoParts', () => {
  it('lists length, air date and end time', () => {
    const now = new Date(2026, 11, 8, 21, 10);
    const ep = item({
      runTimeTicks: 45 * 60 * TICKS_PER_SECOND,
      premiereDate: '2020-03-04T12:00:00.0000000Z',
    });
    const parts = episodeInfoParts(ep, now);
    expect(parts[0]).toBe('45m');
    expect(parts[1]).toBe(
      new Date(ep.premiereDate as string).toLocaleDateString(getLocaleTag(), {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      }),
    );
    expect(parts[2]).toContain(endsAt(ep, now) as string);
    expect(parts).toHaveLength(3);
  });

  it('skips what is unknown', () => {
    expect(episodeInfoParts(item(), new Date())).toEqual([]);
  });
});

describe('castForEpisode', () => {
  const person = (name: string, type: string, id?: string) => ({
    name,
    type,
    id,
  });

  it('cast lists directors, writers, guests, then regulars once each', () => {
    const ep = item({
      people: [
        person('Ann Actor', 'Actor', 'a1'),
        person('Gus Guest', 'GuestStar', 'g1'),
        person('Wren Writer', 'Writer', 'w1'),
        person('Dee Director', 'Director', 'd1'),
      ],
    });
    const series = item({
      people: [
        person('Ann Actor', 'Actor', 'a1'),
        person('Gus Guest', 'Actor', 'g1'),
        person('Ray Regular', 'Actor', 'r1'),
        person('Nameless Pal', 'Actor'),
      ],
    });
    expect(castForEpisode(ep, series).map((p) => p.name)).toEqual([
      'Dee Director',
      'Wren Writer',
      'Gus Guest',
      'Ann Actor',
      'Ray Regular',
      'Nameless Pal',
    ]);
  });

  it('matches by name when there is no id and caps at 20', () => {
    const series = item({
      people: Array.from({length: 30}, (_, i) => person(`P${i}`, 'Actor')),
    });
    const ep = item({people: [person('P0', 'GuestStar')]});
    const cast = castForEpisode(ep, series);
    expect(cast).toHaveLength(20);
    expect(cast.filter((p) => p.name === 'P0')).toHaveLength(1);
  });
});

describe('random helpers', () => {
  it('shuffled keeps every item exactly once and does not mutate', () => {
    const input = [1, 2, 3, 4, 5, 6];
    const copy = [...input];
    let n = 0;
    const out = shuffled(input, () => (n += 0.37) % 1);
    expect(input).toEqual(copy);
    expect([...out].sort()).toEqual(copy);
  });

  it('pickRandom of [] is undefined', () => {
    expect(pickRandom([], () => 0.5)).toBeUndefined();
  });

  it('pickRandom picks by the random value', () => {
    expect(pickRandom(['a', 'b', 'c'], () => 0.5)).toBe('b');
    expect(pickRandom(['a', 'b', 'c'], () => 0.999)).toBe('c');
  });
});
