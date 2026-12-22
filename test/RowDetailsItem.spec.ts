import {
  rowBadges,
  toRowDetailsItem,
} from '../src/screens/HomeScreen/rowDetailsItem';
import type {JellyfinMediaItem} from '../src/services/jellyfin/types';

const TICKS_PER_MINUTE = 600_000_000;

const ctx = {
  spoiler: 'off' as const,
  badges: true,
  isNextUp: false,
  position: 3,
  total: 20,
};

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
  mediaStreams: [
    {type: 'Video', codec: 'hevc', width: 3840, videoRangeType: 'HDR10'},
    {type: 'Audio', codec: 'eac3'},
  ],
};

const episode: JellyfinMediaItem = {
  id: 'e1',
  name: 'Sample Episode',
  type: 'Episode',
  seriesName: 'Sample Show',
  parentIndexNumber: 2,
  indexNumber: 4,
  runTimeTicks: 30 * TICKS_PER_MINUTE,
  resumePositionTicks: 6 * TICKS_PER_MINUTE,
  officialRating: 'TV-14',
  overview: 'What happens in the episode.',
};

describe('toRowDetailsItem', () => {
  it('builds a movie: title, logo, facts, badges, synopsis', () => {
    expect(toRowDetailsItem(film, ctx)).toEqual({
      title: 'Sample Film',
      logoUrl: 'https://x/Items/f1/Images/Logo',
      facts: 'Drama, Mystery · 2019 · 2h 14m · PG-13 · ★ 7.8',
      badges: ['4K', 'HEVC', 'HDR'],
      synopsis: 'Invented synopsis.',
      a11y: expect.stringContaining('3 of 20'),
    });
  });

  it('shows the season count for a series', () => {
    const show: JellyfinMediaItem = {
      id: 's1',
      name: 'Sample Show',
      type: 'Series',
      genres: ['Comedy'],
      productionYear: 2020,
      childCount: 3,
      officialRating: 'TV-14',
    };
    expect(toRowDetailsItem(show, ctx).facts).toBe(
      'Comedy · 2020 · 3 Seasons · TV-14',
    );
  });

  it('shows the episode code and the time left for an episode in progress', () => {
    const details = toRowDetailsItem(episode, ctx);
    expect(details.title).toBe('Sample Show');
    expect(details.facts).toBe('S02E04 · 24m left · TV-14');
  });

  it('shows the runtime for an episode not started', () => {
    expect(
      toRowDetailsItem({...episode, resumePositionTicks: undefined}, ctx).facts,
    ).toBe('S02E04 · 30m · TV-14');
  });

  it('leaves the badges out when the setting is off', () => {
    expect(toRowDetailsItem(film, {...ctx, badges: false}).badges).toEqual([]);
  });

  it('hides a Next Up episode synopsis when spoilers hide synopses', () => {
    const details = toRowDetailsItem(episode, {
      ...ctx,
      spoiler: 'blur_thumbs_and_hide_synopsis',
      isNextUp: true,
    });
    expect(details.synopsis).toBe(
      'Episode description hidden to prevent spoilers.',
    );
  });

  it('keeps the synopsis when spoilers only blur thumbnails', () => {
    expect(
      toRowDetailsItem(episode, {
        ...ctx,
        spoiler: 'blur_thumbs',
        isNextUp: true,
      }).synopsis,
    ).toBe('What happens in the episode.');
  });

  it('reads title, facts and position aloud', () => {
    expect(toRowDetailsItem(film, ctx).a11y).toBe(
      'Sample Film, Drama, Mystery · 2019 · 2h 14m · PG-13 · ★ 7.8, 3 of 20',
    );
  });
});

describe('rowBadges', () => {
  it('names resolution, codec and range', () => {
    expect(
      rowBadges({
        ...film,
        mediaStreams: [
          {type: 'Video', codec: 'h264', width: 1920, videoRangeType: 'SDR'},
        ],
      }),
    ).toEqual(['1080p', 'H.264']);
    expect(
      rowBadges({
        ...film,
        mediaStreams: [
          {type: 'Video', codec: 'av1', width: 1280, videoRangeType: 'DOVI'},
        ],
      }),
    ).toEqual(['720p', 'AV1', 'DV']);
  });

  it('is empty when the item has no streams', () => {
    expect(rowBadges({...film, mediaStreams: undefined})).toEqual([]);
  });
});
