import React from 'react';
import {render} from '@testing-library/react-native';
import {CastRow} from '../src/components/detail/CastRow';
import {SimilarRow} from '../src/components/detail/SimilarRow';
import {MovieActions} from '../src/screens/MovieScreen/MovieActions';
import {SearchIdlePane} from '../src/screens/SearchScreen/SearchIdlePane';
import {EpisodeRow} from '../src/screens/SeriesScreen/EpisodeRow';
import {SeasonPills} from '../src/screens/SeriesScreen/SeasonPills';
import {SeriesActions} from '../src/screens/SeriesScreen/SeriesActions';
import type {JellyfinMediaItem} from '../src/services/jellyfin/types';

jest.mock('@amazon-devices/react-native-kepler', () => {
  const MockReact = require('react');
  const {View} = require('react-native');
  return {
    ...jest.requireActual('@amazon-devices/react-native-kepler'),
    TVFocusGuideView: (props: Record<string, unknown>) =>
      MockReact.createElement(View, props),
  };
});

const noop = () => undefined;
const media = (id: string, type: string, extra = {}) =>
  ({id, name: id, type, ...extra} as JellyfinMediaItem);
const cards = {current: new Map<string, any>()};

/** With nothing further that way, the TV drops focus into the row below. */
const heldAt = (
  edge: 'trapFocusLeft' | 'trapFocusRight',
  view: ReturnType<typeof render>,
  testID: string,
) => {
  let node: any = view.getByTestId(testID);
  while (node) {
    if (node.props[edge]) {
      return true;
    }
    node = node.parent;
  }
  return false;
};

const rows: [string, string, React.ReactElement][] = [
  [
    'seasons',
    'season-pill-s2',
    <SeasonPills
      seasons={[
        media('s1', 'Season', {indexNumber: 1}),
        media('s2', 'Season', {indexNumber: 2}),
      ]}
      selectedId="s1"
      onSelect={noop}
    />,
  ],
  [
    'episodes',
    'episode-card-e1',
    <EpisodeRow
      episodes={[media('e1', 'Episode', {indexNumber: 1})]}
      state="ready"
      onFocusEpisode={noop}
      onSelectEpisode={noop}
      onRetry={noop}
    />,
  ],
  [
    'cast',
    'cast-card-p1',
    <CastRow
      people={[{id: 'p1', name: 'Ada Example', type: 'Actor'}]}
      onSelectPerson={noop}
    />,
  ],
  [
    'similar titles',
    'similar-card-m1',
    <SimilarRow
      items={[media('m1', 'Movie')]}
      cards={cards}
      onSelectItem={noop}
      onMenuItem={noop}
    />,
  ],
  [
    'movie buttons',
    'movie-favorite-button',
    <MovieActions
      item={media('m1', 'Movie')}
      pillRef={null}
      showAudio={false}
      showSubtitles={false}
      onPlay={noop}
      onPlayFromStart={noop}
      onToggleWatched={noop}
      onToggleFavorite={noop}
      onTrailer={noop}
      onSource={noop}
      onAudio={noop}
      onSubtitles={noop}
    />,
  ],
  [
    'series buttons',
    'series-favorite-button',
    <SeriesActions
      nextUp={null}
      seasonNumber={1}
      seasonPlayed={false}
      isFavorite={false}
      onResume={noop}
      onRandom={noop}
      onShuffle={noop}
      onMarkSeason={noop}
      onFavorite={noop}
      onTrailer={noop}
    />,
  ],
  [
    'recent searches',
    'search-recent-clear',
    <SearchIdlePane
      recent={['one']}
      latest={[]}
      cards={cards}
      onPickRecent={noop}
      onClearRecent={noop}
      onSelectItem={noop}
      onMenuItem={noop}
    />,
  ],
];

describe('the right end of a row', () => {
  it.each(rows)('%s: Right stays on the last one', (_name, testID, row) => {
    expect(heldAt('trapFocusRight', render(row), testID)).toBe(true);
  });
});

// Search keeps Left free: it opens the side menu there.
describe('the left end of a row on a page without the side menu', () => {
  it.each(rows.filter(([name]) => name !== 'recent searches'))(
    '%s: Left stays on the first one',
    (_name, testID, row) => {
      expect(heldAt('trapFocusLeft', render(row), testID)).toBe(true);
    },
  );
});
