import React from 'react';
import {render} from '@testing-library/react-native';
import {SeriesTop} from '../src/screens/SeriesScreen/SeriesTop';
import type {JellyfinMediaItem} from '../src/services/jellyfin/types';

const series = {
  id: 's1',
  name: 'Sample Show',
  type: 'Series',
  productionYear: 2019,
  status: 'Continuing',
  genres: ['Drama'],
  communityRating: 8.2,
  overview: 'A series about invented people.',
} as JellyfinMediaItem;

const episode = {
  id: 'e5',
  name: 'Sample Episode',
  type: 'Episode',
  parentIndexNumber: 2,
  indexNumber: 6,
  runTimeTicks: 27_000_000_000,
  communityRating: 7.5,
  overview: 'The synopsis of the episode.',
} as JellyfinMediaItem;

describe('SeriesTop', () => {
  it('shows the series overview with no episode', () => {
    const view = render(<SeriesTop series={series} seasonCount={3} />);
    expect(view.getByText('A series about invented people.')).toBeTruthy();
    expect(view.getByText('2019– · 3 seasons')).toBeTruthy();
    expect(view.getByText('Drama')).toBeTruthy();
    expect(view.getByTestId('detail-rating').props.children.join('')).toBe(
      '★ 8.2',
    );
    expect(view.queryByTestId('series-top-episode-name')).toBeNull();
  });

  it('shows SEASON · EPISODE label, name and synopsis for a focused episode', () => {
    const view = render(
      <SeriesTop series={series} seasonCount={3} episode={episode} />,
    );
    expect(view.getByText('SEASON 2 · EPISODE 6')).toBeTruthy();
    expect(view.getByText('Sample Episode')).toBeTruthy();
    expect(view.getByText('The synopsis of the episode.')).toBeTruthy();
    expect(view.queryByText('A series about invented people.')).toBeNull();
    expect(view.getByTestId('detail-overview').props.numberOfLines).toBe(3);
  });
});
