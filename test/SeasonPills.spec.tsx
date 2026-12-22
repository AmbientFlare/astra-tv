import React from 'react';
import {fireEvent, render} from '@testing-library/react-native';
import {SeasonPills} from '../src/screens/SeriesScreen/SeasonPills';
import type {JellyfinMediaItem} from '../src/services/jellyfin/types';

const season = (n: number, extra: Partial<JellyfinMediaItem> = {}) =>
  ({
    id: `s${n}`,
    name: `Season ${n}`,
    type: 'Season',
    indexNumber: n,
    ...extra,
  } as JellyfinMediaItem);

describe('SeasonPills', () => {
  it('shows Season N with a count badge, a check badge or none', () => {
    const view = render(
      <SeasonPills
        seasons={[
          season(1, {isPlayed: true}),
          season(2, {unplayedItemCount: 4}),
          season(3),
        ]}
        selectedId="s2"
        onSelect={jest.fn()}
      />,
    );
    expect(view.getByText('Season 2')).toBeTruthy();
    expect(view.getByTestId('season-badge-s1')).toHaveTextContent('✓');
    expect(view.getByTestId('season-badge-s2')).toHaveTextContent('4');
    expect(view.queryByTestId('season-badge-s3')).toBeNull();
  });

  it('selecting a pill reports its season', () => {
    const onSelect = jest.fn();
    const view = render(
      <SeasonPills
        seasons={[season(1)]}
        selectedId={null}
        onSelect={onSelect}
      />,
    );
    fireEvent(view.getByTestId('season-pill-s1'), 'onPress', {nativeEvent: {}});
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({id: 's1'}));
  });
});
