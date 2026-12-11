/**
 * The player names what plays next: "Next Episode" before an episode, "Up
 * next" before anything else a shuffle plays (a movie, music video or video).
 */
import React from 'react';
import {render} from '@testing-library/react-native';
import {
  CreditsPrompt,
  EndOfEpisodePrompt,
} from '../src/screens/PlayerScreen/PlayerPanels';
import {t} from '../src/i18n';
import type {JellyfinMediaItem} from '../src/services/jellyfin';

const next = (type: string) =>
  ({
    id: 'next',
    name: 'Sample Movie',
    type,
    seriesName: type === 'Episode' ? 'Sample Show' : undefined,
    parentIndexNumber: 1,
    indexNumber: 2,
  } as JellyfinMediaItem);

const confirm = (type: string) => (
  <EndOfEpisodePrompt nextEpisode={next(type)} prompt={{kind: 'confirm'}} />
);

describe('player next-title label', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('keeps the episode wording on the end prompt before an episode', () => {
    const view = render(confirm('Episode'));
    expect(view.getByText(t('detail.nextEpisode'))).toBeTruthy();
    expect(view.getByText(t('player.pressNextEpisode'))).toBeTruthy();
    view.unmount();
  });

  it.each(['Movie', 'MusicVideo', 'Video'])(
    'says Up next on the end prompt before a %s',
    (type) => {
      const view = render(confirm(type));
      expect(view.queryByText(t('detail.nextEpisode'))).toBeNull();
      expect(view.queryByText(t('player.pressNextEpisode'))).toBeNull();
      expect(view.getByText(t('player.upNext'))).toBeTruthy();
      expect(view.getByText(t('player.pressUpNext'))).toBeTruthy();
      view.unmount();
    },
  );

  it('names the next title on the credits prompt by its kind', () => {
    const episode = render(<CreditsPrompt hasNext />);
    expect(episode.getByText(t('detail.nextEpisode'))).toBeTruthy();
    episode.unmount();

    const movie = render(<CreditsPrompt hasNext nextIsEpisode={false} />);
    expect(movie.queryByText(t('detail.nextEpisode'))).toBeNull();
    expect(movie.getByText(t('player.upNext'))).toBeTruthy();
    movie.unmount();
  });
});
