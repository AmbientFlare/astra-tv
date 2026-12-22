import React from 'react';
import {StyleSheet} from 'react-native';
import {fireEvent, render} from '@testing-library/react-native';
import {EpisodeRow} from '../src/screens/SeriesScreen/EpisodeRow';
import type {JellyfinMediaItem} from '../src/services/jellyfin/types';

const MINUTE = 600_000_000;
const episode = (n: number, extra: Partial<JellyfinMediaItem> = {}) =>
  ({
    id: `e${n}`,
    name: `Sample Episode ${n}`,
    type: 'Episode',
    indexNumber: n,
    runTimeTicks: 42 * MINUTE,
    ...extra,
  } as JellyfinMediaItem);

const props = () => ({
  onFocusEpisode: jest.fn(),
  onSelectEpisode: jest.fn(),
  onMenuEpisode: jest.fn(),
  onRetry: jest.fn(),
});

describe('EpisodeRow', () => {
  it('shows number, name and length under each card', () => {
    const view = render(
      <EpisodeRow episodes={[episode(6)]} state="ready" {...props()} />,
    );
    expect(view.getByText('6. Sample Episode 6')).toBeTruthy();
    expect(view.getByText('42m')).toBeTruthy();
  });

  it('watched episode is faded with a check', () => {
    const view = render(
      <EpisodeRow
        episodes={[episode(1, {isPlayed: true}), episode(2)]}
        state="ready"
        {...props()}
      />,
    );
    expect(view.getByTestId('episode-check-e1')).toBeTruthy();
    expect(view.queryByTestId('episode-check-e2')).toBeNull();
    expect(
      StyleSheet.flatten(view.getByTestId('episode-art-e1').props.style),
    ).toMatchObject({opacity: 0.5});
    expect(
      StyleSheet.flatten(view.getByTestId('episode-art-e2').props.style)
        .opacity,
    ).toBeUndefined();
  });

  it('in-progress episode shows a bar', () => {
    const view = render(
      <EpisodeRow
        episodes={[episode(3, {resumePositionTicks: 21 * MINUTE})]}
        state="ready"
        {...props()}
      />,
    );
    expect(
      StyleSheet.flatten(view.getByTestId('episode-progress-e3').props.style),
    ).toMatchObject({height: 3});
    expect(
      StyleSheet.flatten(
        view.getByTestId('episode-progress-fill-e3').props.style,
      ),
    ).toMatchObject({width: '50%'});
  });

  it('select and focus report the episode', () => {
    const p = props();
    const view = render(
      <EpisodeRow episodes={[episode(1)]} state="ready" {...p} />,
    );
    fireEvent(view.getByTestId('episode-card-e1'), 'onFocusChange', {
      nativeEvent: {focused: true},
    });
    fireEvent(view.getByTestId('episode-card-e1'), 'onPress', {
      nativeEvent: {},
    });
    expect(p.onFocusEpisode).toHaveBeenCalledWith(
      expect.objectContaining({id: 'e1'}),
    );
    expect(p.onSelectEpisode).toHaveBeenCalledWith(
      expect.objectContaining({id: 'e1'}),
    );
  });

  it('hold on an episode opens the pop-up, not playback', () => {
    const p = props();
    const view = render(
      <EpisodeRow episodes={[episode(1)]} state="ready" {...p} />,
    );
    fireEvent(view.getByTestId('episode-card-e1'), 'onLongPress', {
      nativeEvent: {reason: 'hold'},
    });
    expect(p.onMenuEpisode).toHaveBeenCalledWith(
      expect.objectContaining({id: 'e1'}),
      expect.anything(),
    );
    expect(p.onSelectEpisode).not.toHaveBeenCalled();
  });

  it('the pop-up is placed by the picture, not the caption under it', () => {
    const p = props();
    const view = render(
      <EpisodeRow episodes={[episode(1)]} state="ready" {...p} />,
    );
    fireEvent(view.getByTestId('episode-card-e1'), 'onLongPress', {
      nativeEvent: {reason: 'hold'},
    });
    const target = (p.onMenuEpisode as jest.Mock).mock.calls[0][1];
    expect(target?.props?.testID).toBe('episode-frame-e1');
  });

  it('empty season shows a message and Retry', () => {
    const p = props();
    const view = render(<EpisodeRow episodes={[]} state="empty" {...p} />);
    expect(view.getByText('This season has no episodes yet.')).toBeTruthy();
    fireEvent.press(view.getByTestId('episodes-retry'));
    expect(p.onRetry).toHaveBeenCalledTimes(1);
  });

  it('error shows its own message and Retry', () => {
    const view = render(
      <EpisodeRow episodes={[]} state="error" {...props()} />,
    );
    expect(view.getByText('Could not load the episodes.')).toBeTruthy();
    expect(view.getByTestId('episodes-retry')).toBeTruthy();
  });
});
