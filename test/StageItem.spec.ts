import {toStageItem} from '../src/screens/HomeScreen/stageItem';
import type {JellyfinMediaItem} from '../src/services/jellyfin/types';

const opts = {spoiler: 'off' as const, badges: true, isNextUp: false};

const episode: JellyfinMediaItem = {
  id: 'e1',
  name: 'Name',
  type: 'Episode',
  seriesName: 'Show',
  parentIndexNumber: 2,
  indexNumber: 4,
  overview: 'Plot',
  backdropUrl: 'https://h/episode-backdrop',
  seriesBackdropUrl: 'https://h/series-backdrop',
  isPlayed: false,
};

describe('toStageItem', () => {
  it('copes with an item missing every optional field', () => {
    const stage = toStageItem({id: 'm', name: 'Bare', type: 'Movie'}, opts);
    expect(stage.title).toBe('Bare');
    expect(stage.badges).toEqual([]);
    expect(stage.spoilerMasked).toBe(false);
    Object.values(stage).forEach((value) => {
      if (typeof value === 'string') {
        expect(value).not.toMatch(/undefined|null|NaN/);
      }
    });
  });

  it('writes the episode subtitle', () => {
    expect(toStageItem(episode, opts).subtitle).toBe('S02 • E04 — Name');
    expect(toStageItem(episode, opts).title).toBe('Show');
  });

  it('hides an unwatched Next Up synopsis', () => {
    const stage = toStageItem(episode, {
      ...opts,
      spoiler: 'blur_thumbs_and_hide_synopsis',
      isNextUp: true,
    });
    expect(stage.synopsis).toBe(
      'Episode description hidden to prevent spoilers.',
    );
    expect(stage.spoilerMasked).toBe(true);
  });

  it('keeps the synopsis of a watched episode', () => {
    const stage = toStageItem(
      {...episode, isPlayed: true},
      {...opts, spoiler: 'blur_thumbs_and_hide_synopsis', isNextUp: true},
    );
    expect(stage.synopsis).toBe('Plot');
    expect(stage.spoilerMasked).toBe(false);
  });

  it('uses the series fanart when blurring thumbnails', () => {
    const stage = toStageItem(episode, {
      ...opts,
      spoiler: 'blur_thumbs',
      isNextUp: true,
    });
    expect(stage.backdropUrl).toBe('https://h/series-backdrop');
    expect(stage.synopsis).toBe('Plot');
  });

  it('leaves badges off when the setting is off', () => {
    const stage = toStageItem(
      {...episode, mediaStreams: [{type: 'Video', width: 3840}]},
      {...opts, badges: false},
    );
    expect(stage.badges).toEqual([]);
  });

  it('writes the movie line', () => {
    const stage = toStageItem(
      {
        id: 'm',
        name: 'Film',
        type: 'Movie',
        productionYear: 2019,
        runTimeTicks: 8040 * 10_000_000,
        officialRating: 'PG-13',
        communityRating: 7.84,
      },
      opts,
    );
    expect(stage).toMatchObject({
      year: '2019',
      runtime: '2h 14m',
      rating: 'PG-13',
      communityRating: '7.8',
    });
  });
});
