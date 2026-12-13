/**
 * Moving focus along the episode row redraws only the cards whose focus
 * changed. The page draws again on each move (the episode on top and its
 * cast follow focus), and that must not redraw the season pills, every
 * episode, the cast or the similar posters with it. Titles here are invented.
 */
import React from 'react';
import {act, fireEvent, render} from '@testing-library/react-native';
import {useKeplerBackHandler} from '@amazon-devices/react-native-kepler';
import {SeriesScreen} from '../src/screens/SeriesScreen';
import {
  getEpisodes,
  getItemDetails,
  getSeasons,
  getSeriesNextUp,
  getSimilarItems,
} from '../src/services/jellyfin';
import type {JellyfinMediaItem} from '../src/services/jellyfin/types';
import type {ServerProfile} from '../src/services/storage';

jest.mock('../src/services/jellyfin', () => ({
  ...jest.requireActual('../src/services/jellyfin'),
  getEpisodes: jest.fn(),
  getItemDetails: jest.fn(),
  getSeasons: jest.fn(),
  getSeriesNextUp: jest.fn(),
  getSimilarItems: jest.fn(),
}));

jest.mock('../src/services/storage', () => ({
  ...jest.requireActual('../src/services/storage'),
  readVersionPick: async () => undefined,
  writeVersionPick: async () => undefined,
  clearVersionPick: async () => undefined,
}));

// Every card on the page is a press target; the stand-in has no memo of its
// own, so its count goes up each time the card around it draws again.
const mockDraws = new Map<string, number>();

jest.mock('@astra/home-native', () => {
  const MockReact = require('react');
  const actual = jest.requireActual('@astra/home-native');
  return {
    ...actual,
    AstraPressTarget: MockReact.forwardRef((props: any, ref: any) => {
      mockDraws.set(props.testID, (mockDraws.get(props.testID) ?? 0) + 1);
      return MockReact.createElement(actual.AstraPressTarget, {...props, ref});
    }),
  };
});

// The buttons, the pill and the backdrop, counted the same way.
jest.mock('../src/components/RoundButton', () => {
  const MockReact = require('react');
  const actual = jest.requireActual('../src/components/RoundButton');
  return {
    RoundButton: MockReact.forwardRef((props: any, ref: any) => {
      mockDraws.set(props.testID, (mockDraws.get(props.testID) ?? 0) + 1);
      return MockReact.createElement(actual.RoundButton, {...props, ref});
    }),
  };
});
jest.mock('../src/components/detail/ResumePill', () => {
  const MockReact = require('react');
  const actual = jest.requireActual('../src/components/detail/ResumePill');
  return {
    ResumePill: (props: any) => {
      mockDraws.set('resume-pill', (mockDraws.get('resume-pill') ?? 0) + 1);
      return MockReact.createElement(actual.ResumePill, props);
    },
  };
});
jest.mock('../src/components/FocusedBackdrop', () => {
  const MockReact = require('react');
  const actual = jest.requireActual('../src/components/FocusedBackdrop');
  return {
    FocusedBackdrop: (props: any) => {
      mockDraws.set('backdrop', (mockDraws.get('backdrop') ?? 0) + 1);
      return MockReact.createElement(actual.FocusedBackdrop, props);
    },
  };
});

const profile: ServerProfile = {
  accessToken: 'token-123',
  id: 'server:user',
  lastUsed: 1,
  name: 'Test Server',
  serverType: 'jellyfin',
  serverUrl: 'https://media.example.com',
  userId: 'user-1',
};

const person = (id: string, type: string) => ({
  id,
  name: `Ada Example ${id}`,
  type,
});

const season = (n: number) =>
  ({
    id: `s${n}`,
    name: `Season ${n}`,
    type: 'Season',
    indexNumber: n,
    seriesId: 'series-1',
  } as JellyfinMediaItem);

const episode = (n: number) =>
  ({
    id: `e1${n}`,
    name: `Sample Episode ${n}`,
    type: 'Episode',
    seriesId: 'series-1',
    seasonId: 's1',
    parentId: 's1',
    parentIndexNumber: 1,
    indexNumber: n,
  } as JellyfinMediaItem);

const similar = (n: number) =>
  ({
    id: `m${n}`,
    name: `Sample Movie ${n}`,
    type: 'Movie',
    imageUrl: `http://media.invalid/m${n}.jpg`,
  } as JellyfinMediaItem);

const settle = async () => {
  await act(async () => {
    for (let turn = 0; turn < 12; turn += 1) {
      await Promise.resolve();
    }
  });
};

const focusChange = (
  screen: ReturnType<typeof render>,
  testID: string,
  focused: boolean,
) =>
  fireEvent(screen.getByTestId(testID), 'onFocusChange', {
    nativeEvent: {focused},
  });

beforeEach(() => {
  jest.resetAllMocks();
  mockDraws.clear();
  (useKeplerBackHandler as jest.Mock).mockReturnValue({
    addEventListener: jest.fn(() => ({remove: jest.fn()})),
  });
  (getItemDetails as jest.Mock).mockImplementation(
    async (_url, _token, _user, id: string) =>
      id === 'series-1'
        ? {
            id: 'series-1',
            name: 'Sample Show',
            type: 'Series',
            backdropUrl: 'http://media.invalid/backdrop.jpg',
            remoteTrailers: [{url: 'http://media.invalid/trailer'}],
            people: [person('a', 'Actor'), person('b', 'Actor')],
          }
        : {
            ...episode(Number(id.slice(2))),
            mediaSources: [
              {
                Id: 'v1',
                MediaStreams: [
                  {Type: 'Audio', Index: 1},
                  {Type: 'Audio', Index: 2},
                  {Type: 'Subtitle', Index: 3},
                ],
              },
            ],
          },
  );
  (getSeasons as jest.Mock).mockResolvedValue([season(1), season(2)]);
  (getEpisodes as jest.Mock).mockResolvedValue(
    [1, 2, 3, 4].map((n) => episode(n)),
  );
  (getSeriesNextUp as jest.Mock).mockResolvedValue(episode(1));
  (getSimilarItems as jest.Mock).mockResolvedValue([1, 2, 3].map(similar));
});

describe('series page redraws', () => {
  it('redraws only the two episode cards whose focus changed', async () => {
    const screen = render(
      <SeriesScreen
        seriesId="series-1"
        onPlay={jest.fn()}
        onSelectItem={jest.fn()}
        onSelectPerson={jest.fn()}
        serverProfile={profile}
      />,
    );
    await settle();
    focusChange(screen, 'episode-card-e11', true);
    const before = new Map(mockDraws);
    expect(before.get('similar-card-m2')).toBeGreaterThan(0);
    expect(before.get('cast-card-a')).toBeGreaterThan(0);
    expect(before.get('season-pill-s2')).toBeGreaterThan(0);

    focusChange(screen, 'episode-card-e11', false);
    focusChange(screen, 'episode-card-e12', true);

    const redrawn = [...before.keys()].filter(
      (id) => mockDraws.get(id) !== before.get(id),
    );
    expect(redrawn.sort()).toEqual(['episode-card-e11', 'episode-card-e12']);
  });
});

describe('rows that keep their handlers', () => {
  it("call the page's latest handlers, not the first ones", async () => {
    const first = {
      onPlay: jest.fn(),
      onSelectItem: jest.fn(),
      onSelectPerson: jest.fn(),
    };
    const screen = render(
      <SeriesScreen seriesId="series-1" serverProfile={profile} {...first} />,
    );
    await settle();
    const latest = {
      onPlay: jest.fn(),
      onSelectItem: jest.fn(),
      onSelectPerson: jest.fn(),
    };
    screen.rerender(
      <SeriesScreen seriesId="series-1" serverProfile={profile} {...latest} />,
    );

    fireEvent.press(screen.getByTestId('similar-card-m2'));
    fireEvent.press(screen.getByTestId('cast-card-b'));
    await act(async () => {
      fireEvent.press(screen.getByTestId('episode-card-e13'));
    });
    await settle();

    expect(first.onSelectItem).not.toHaveBeenCalled();
    expect(first.onSelectPerson).not.toHaveBeenCalled();
    expect(first.onPlay).not.toHaveBeenCalled();
    expect(latest.onSelectItem).toHaveBeenCalledWith(similar(2));
    expect(latest.onSelectPerson).toHaveBeenCalledWith('b', 'Ada Example b');
    expect(latest.onPlay).toHaveBeenCalledWith(
      expect.objectContaining({id: 'e13'}),
      expect.anything(),
    );
  });
});
