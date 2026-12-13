import {posterActions} from '../src/components/posterActions/actions';
import type {JellyfinMediaItem} from '../src/services/jellyfin/types';

const TICKS = 10_000_000;

const movie = (o: {
  resume?: number;
  runtime?: number;
  played?: boolean;
  fav?: boolean;
  sources?: number;
}) =>
  ({
    id: 'm1',
    name: 'Invented Title',
    type: 'Movie',
    runTimeTicks: o.runtime ? o.runtime * TICKS : undefined,
    resumePositionTicks: o.resume ? o.resume * TICKS : undefined,
    isPlayed: o.played,
    isFavorite: o.fav,
    mediaSources: Array.from({length: o.sources ?? 1}, (_, i) => ({
      Id: `s${i}`,
    })),
  } as unknown as JellyfinMediaItem);

const show = () =>
  ({id: 'sh1', name: 'Invented Show', type: 'Series'} as JellyfinMediaItem);

const episode = (o: {season: number; episode: number}) =>
  ({
    id: 'e1',
    name: 'Invented Episode',
    type: 'Episode',
    parentIndexNumber: o.season,
    indexNumber: o.episode,
  } as JellyfinMediaItem);

describe('posterActions', () => {
  it('offers a plain Resume for a part-watched item with no known length', () => {
    const actions = posterActions(movie({resume: 1800}));
    expect(actions.map((a) => a.id)).toEqual([
      'resume',
      'restart',
      'markWatched',
      'favorite',
      'details',
    ]);
    expect(actions[0].label).toBe('Resume');
  });

  it('offers resume with time left, restart, watched, favorite, details for a part-watched movie', () => {
    expect(
      posterActions(movie({resume: 30 * 60, runtime: 120 * 60})).map(
        (a) => a.id,
      ),
    ).toEqual(['resume', 'restart', 'markWatched', 'favorite', 'details']);
    expect(posterActions(movie({resume: 1800, runtime: 7200}))[0].label).toBe(
      'Resume · 1h 30m left',
    );
  });
  it('offers play and no restart without progress', () => {
    expect(posterActions(movie({})).map((a) => a.id)).toEqual([
      'play',
      'markWatched',
      'favorite',
      'details',
    ]);
  });
  it('offers unwatched and unfavorite when already set', () => {
    expect(
      posterActions(movie({played: true, fav: true})).map((a) => a.id),
    ).toEqual(['play', 'markUnwatched', 'unfavorite', 'details']);
  });
  it('adds the version action last when there are several versions', () => {
    expect(posterActions(movie({sources: 2})).at(-1)?.id).toBe('version');
  });
  it('offers a show its next episode, favorites and details, never watched', () => {
    const actions = posterActions(show(), episode({season: 2, episode: 5}));
    expect(actions.map((a) => a.id)).toEqual([
      'resumeNext',
      'favorite',
      'details',
    ]);
    expect(actions[0].label).toBe('Resume S2 · E5');
  });
  it('leaves out resumeNext when a show has nothing unplayed', () => {
    expect(posterActions(show(), null).map((a) => a.id)).toEqual([
      'favorite',
      'details',
    ]);
  });
});
