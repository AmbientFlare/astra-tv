import React from 'react';
import {ScrollView} from 'react-native';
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
import {setFavorite, setPlayed} from '../src/services/jellyfin/reporting';
import type {JellyfinMediaItem} from '../src/services/jellyfin/types';
import {readVersionPick, ServerProfile} from '../src/services/storage';

jest.mock('../src/services/jellyfin', () => ({
  ...jest.requireActual('../src/services/jellyfin'),
  getEpisodes: jest.fn(),
  getItemDetails: jest.fn(),
  getSeasons: jest.fn(),
  getSeriesNextUp: jest.fn(),
  getSimilarItems: jest.fn(),
}));

// resetAllMocks wipes the AsyncStorage stand-in, so the picks live in a map
// (plain functions, which it leaves alone).
const mockPicks = new Map<string, string>();

jest.mock('../src/services/storage', () => ({
  ...jest.requireActual('../src/services/storage'),
  readVersionPick: async (id: string) => mockPicks.get(id),
  writeVersionPick: async (id: string, source: string) => {
    mockPicks.set(id, source);
  },
  clearVersionPick: async (id: string) => {
    mockPicks.delete(id);
  },
}));

jest.mock('../src/services/jellyfin/reporting', () => ({
  setFavorite: jest.fn(async () => undefined),
  setPlayed: jest.fn(async () => undefined),
}));

// Records which card a focus request reached.
const mockFocusIds: string[] = [];

jest.mock('@astra/home-native', () => {
  const MockReact = require('react');
  const actual = jest.requireActual('@astra/home-native');
  return {
    ...actual,
    AstraPressTarget: MockReact.forwardRef((props: any, ref: any) =>
      MockReact.createElement(actual.AstraPressTarget, {
        ...props,
        ref: (node: any) => {
          if (node) {
            node.requestTVFocus = () => mockFocusIds.push(props.testID);
            node.measureInWindow = (done: any) => done(0, 0, 100, 100);
          }
          if (typeof ref === 'function') {
            ref(node);
          } else if (ref) {
            ref.current = node;
          }
        },
      }),
    ),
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

const source = (id: string) => ({Id: id, Name: `Cut ${id}`});
const person = (id: string, type: string) => ({
  id,
  name: `Person ${id}`,
  type,
});

const series = (extra: Partial<JellyfinMediaItem> = {}) =>
  ({
    id: 'series-1',
    name: 'Sample Show',
    type: 'Series',
    people: [person('regular', 'Actor')],
    ...extra,
  } as JellyfinMediaItem);

const season = (n: number) =>
  ({
    id: `s${n}`,
    name: `Season ${n}`,
    type: 'Season',
    indexNumber: n,
    seriesId: 'series-1',
    childCount: 2,
    unplayedItemCount: 2,
  } as JellyfinMediaItem);

const episode = (
  s: number,
  n: number,
  extra: Partial<JellyfinMediaItem> = {},
) =>
  ({
    id: `e${s}${n}`,
    name: `Sample Episode ${s}${n}`,
    type: 'Episode',
    seriesId: 'series-1',
    seasonId: `s${s}`,
    parentId: `s${s}`,
    parentIndexNumber: s,
    indexNumber: n,
    mediaSources: [source('v1')],
    ...extra,
  } as JellyfinMediaItem);

const catalog = (
  overrides: Record<string, Partial<JellyfinMediaItem>> = {},
) => {
  const list = [episode(1, 1), episode(1, 2), episode(2, 1), episode(2, 2)].map(
    (entry) => ({...entry, ...overrides[entry.id]}),
  );
  return list;
};

const settle = async () => {
  await act(async () => {
    for (let turn = 0; turn < 12; turn += 1) {
      await Promise.resolve();
    }
  });
};

const open = async (
  props: Partial<React.ComponentProps<typeof SeriesScreen>> = {},
  episodes = catalog(),
  beforeSettle?: () => void,
) => {
  (getItemDetails as jest.Mock).mockResolvedValue(series());
  (getSeasons as jest.Mock).mockResolvedValue([season(1), season(2)]);
  (getEpisodes as jest.Mock).mockImplementation(
    async (_url, _token, _user, _series, seasonId?: string) =>
      seasonId
        ? episodes.filter((entry) => entry.seasonId === seasonId)
        : episodes,
  );
  const onPlay = jest.fn();
  beforeSettle?.();
  const screen = render(
    <SeriesScreen
      seriesId="series-1"
      onPlay={onPlay}
      onSelectItem={jest.fn()}
      onSelectPerson={jest.fn()}
      serverProfile={profile}
      {...props}
    />,
  );
  await settle();
  return {screen, onPlay};
};

const layoutOf = (y: number, height: number) => ({
  nativeEvent: {layout: {x: 0, y, width: 900, height}},
});

const pageScroll = (screen: ReturnType<typeof render>) => {
  const scroll = screen
    .UNSAFE_getAllByType(ScrollView)
    .find((node) => node.props.testID === 'series-scroll')!.instance as {
    scrollTo: jest.Mock;
  };
  scroll.scrollTo = jest.fn();
  fireEvent(screen.getByTestId('series-scroll'), 'onLayout', layoutOf(0, 540));
  fireEvent(
    screen.getByTestId('series-episodes'),
    'onLayout',
    layoutOf(440, 210),
  );
  return scroll;
};

const focusCard = (screen: ReturnType<typeof render>, id: string) =>
  fireEvent(screen.getByTestId(`episode-card-${id}`), 'onFocusChange', {
    nativeEvent: {focused: true},
  });

beforeEach(() => {
  jest.resetAllMocks();
  (useKeplerBackHandler as jest.Mock).mockReturnValue({
    addEventListener: jest.fn(() => ({remove: jest.fn()})),
  });
  (getSeriesNextUp as jest.Mock).mockResolvedValue(null);
  (getSimilarItems as jest.Mock).mockResolvedValue([]);
  (setPlayed as jest.Mock).mockResolvedValue(undefined);
  mockPicks.clear();
  mockFocusIds.length = 0;
});

describe('SeriesScreen', () => {
  it('scrolls the episodes into view when one takes focus', async () => {
    const {screen} = await open();
    const scroll = pageScroll(screen);

    focusCard(screen, 'e11');

    expect(scroll.scrollTo).toHaveBeenCalledWith({y: 126, animated: true});
  });

  it('scrolls back to the top when a button takes focus', async () => {
    const {screen} = await open();
    const scroll = pageScroll(screen);
    focusCard(screen, 'e11');
    scroll.scrollTo.mockClear();

    fireEvent(screen.getByTestId('series-random-button'), 'focus');

    expect(scroll.scrollTo).toHaveBeenCalledWith({y: 0, animated: true});
  });

  it('opening an episode selects its season and focuses it, showing it on top', async () => {
    const {screen} = await open({focusEpisodeId: 'e22'});

    expect(screen.getByTestId('episode-card-e22')).toBeTruthy();
    expect(screen.queryByTestId('episode-card-e12')).toBeNull();
    expect(screen.getByTestId('series-top-episode-label').props.children).toBe(
      'SEASON 2 · EPISODE 2',
    );
  });

  it('moving up to the buttons brings back the series overview', async () => {
    const {screen} = await open();

    focusCard(screen, 'e12');
    expect(screen.getByTestId('series-top-episode-name')).toBeTruthy();

    fireEvent(screen.getByTestId('series-random-button'), 'focus');
    expect(screen.queryByTestId('series-top-episode-name')).toBeNull();
    expect(screen.getByTestId('detail-title').props.children).toBe(
      'Sample Show',
    );
  });

  it('one-version episode plays at once; two versions open the picker', async () => {
    const {screen, onPlay} = await open(
      {},
      catalog({e12: {mediaSources: [source('v1'), source('v2')]}}),
    );

    await act(async () => {
      fireEvent.press(screen.getByTestId('episode-card-e11'));
    });
    expect(onPlay).toHaveBeenCalledWith(
      expect.objectContaining({id: 'e11'}),
      {},
    );

    onPlay.mockClear();
    await act(async () => {
      fireEvent.press(screen.getByTestId('episode-card-e12'));
    });
    expect(onPlay).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.press(screen.getByTestId('version-option-v2'));
    });
    expect(await readVersionPick('e12')).toBe('v2');
    expect(onPlay).toHaveBeenCalledWith(expect.objectContaining({id: 'e12'}), {
      mediaSourceId: 'v2',
    });
  });

  it('random picks from all episodes, not just the season', async () => {
    jest.spyOn(Math, 'random').mockReturnValue(0.99);
    const {screen, onPlay} = await open();

    await act(async () => {
      fireEvent.press(screen.getByTestId('series-random-button'));
    });
    await settle();

    expect(onPlay).toHaveBeenCalledWith(
      expect.objectContaining({id: 'e22'}),
      {},
    );
  });

  it('shuffle plays with a shuffle order of every episode', async () => {
    jest.spyOn(Math, 'random').mockReturnValue(0);
    const {screen, onPlay} = await open();

    await act(async () => {
      fireEvent.press(screen.getByTestId('series-shuffle-button'));
    });
    await settle();

    expect(onPlay).toHaveBeenCalledTimes(1);
    const [first, options] = onPlay.mock.calls[0];
    expect([...options.shuffleIds].sort()).toEqual([
      'e11',
      'e12',
      'e21',
      'e22',
    ]);
    expect(options.shuffleIds[0]).toBe(first.id);
  });

  it('cast follows the focused episode', async () => {
    const {screen} = await open(
      {},
      catalog({e11: {people: [person('guest', 'GuestStar')]}}),
    );
    expect(screen.getByTestId('cast-card-regular')).toBeTruthy();
    expect(screen.queryByTestId('cast-card-guest')).toBeNull();

    focusCard(screen, 'e11');
    expect(screen.getByTestId('cast-card-guest')).toBeTruthy();

    fireEvent(screen.getByTestId('series-shuffle-button'), 'focus');
    expect(screen.queryByTestId('cast-card-guest')).toBeNull();
  });

  it('shows no pill until next up has settled, then falls back', async () => {
    let release: (value: null) => void = () => undefined;
    const pending = new Promise<null>((resolve) => {
      release = resolve;
    });
    const {screen} = await open({}, catalog(), () =>
      (getSeriesNextUp as jest.Mock).mockReturnValue(pending),
    );
    expect(screen.queryByText(/Play S1/)).toBeNull();
    expect(screen.queryByTestId('resume-pill')).toBeNull();
    expect(screen.getByTestId('series-pill-space')).toBeTruthy();

    await act(async () => {
      release(null);
    });
    await settle();
    expect(screen.getByText('Play S1 · E1')).toBeTruthy();
  });

  it('after the poster menu closes, focus returns to the episode card', async () => {
    const {screen} = await open();
    const backHandlers: Array<() => boolean> = [];
    (useKeplerBackHandler as jest.Mock).mockReturnValue({
      addEventListener: jest.fn((_event, handler) => {
        backHandlers.push(handler);
        return {remove: jest.fn()};
      }),
    });
    mockFocusIds.length = 0;

    await act(async () => {
      fireEvent(screen.getByTestId('episode-card-e12'), 'onLongPress', {
        nativeEvent: {reason: 'hold'},
      });
    });
    // The test renderer's views never answer a measure; the menu opens
    // once the measure wait runs out.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
    });
    await settle();
    await act(async () => {
      backHandlers[backHandlers.length - 1]();
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    expect(mockFocusIds).toContain('episode-card-e12');
    expect(mockFocusIds).not.toContain('resume-pill');
  });

  it('a Season opens on that season', async () => {
    const {screen} = await open({initialSeasonId: 's2'});

    expect(screen.getByTestId('episode-card-e21')).toBeTruthy();
    expect(screen.queryByTestId('episode-card-e11')).toBeNull();
  });

  it('the pill falls back to the first episode when nothing is next up', async () => {
    const {screen, onPlay} = await open();

    expect(screen.getByText('Play S1 · E1')).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByTestId('resume-pill'));
    });
    expect(onPlay).toHaveBeenCalledWith(
      expect.objectContaining({id: 'e11'}),
      {},
    );
  });

  it('marking a season flips it and every episode in it', async () => {
    const {screen} = await open();

    fireEvent.press(screen.getByTestId('series-season-button'));
    await act(async () => {
      fireEvent.press(screen.getByTestId('confirm-confirm'));
    });
    await settle();

    expect(setPlayed).toHaveBeenCalledWith(
      profile.serverUrl,
      profile.accessToken,
      profile.userId,
      's1',
      true,
    );
    expect(screen.getByTestId('episode-check-e11')).toBeTruthy();
    expect(screen.getByTestId('episode-check-e12')).toBeTruthy();
    expect(screen.getByTestId('season-badge-s1')).toBeTruthy();
  });

  it('says so when the series is gone', async () => {
    const {ServerResponseError} = jest.requireActual(
      '../src/services/jellyfin',
    );
    (getItemDetails as jest.Mock).mockRejectedValue(
      new ServerResponseError('Server request failed 404: /Items/x', 404),
    );
    (getSeasons as jest.Mock).mockResolvedValue([]);
    (getEpisodes as jest.Mock).mockResolvedValue([]);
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

    expect(
      screen.getByText('This item is no longer on the server.'),
    ).toBeTruthy();
  });

  it('handed another series, nothing of the last one stays', async () => {
    (getSeriesNextUp as jest.Mock).mockResolvedValue(episode(1, 2));
    const {screen, onPlay} = await open();
    await act(async () => {
      fireEvent.press(screen.getByTestId('series-favorite-button'));
    });
    expect(setFavorite).toHaveBeenLastCalledWith(
      profile.serverUrl,
      profile.accessToken,
      profile.userId,
      'series-1',
      true,
    );

    // The next series answers its details; its next up is still out.
    (getItemDetails as jest.Mock).mockResolvedValue(
      series({id: 'series-2', name: 'Other Sample Show'}),
    );
    (getSeriesNextUp as jest.Mock).mockReturnValue(new Promise(() => {}));
    screen.rerender(
      <SeriesScreen
        seriesId="series-2"
        onPlay={onPlay}
        onSelectItem={jest.fn()}
        onSelectPerson={jest.fn()}
        serverProfile={profile}
      />,
    );
    await settle();

    expect(screen.queryByTestId('resume-pill')).toBeNull();
    await act(async () => {
      fireEvent.press(screen.getByTestId('series-favorite-button'));
    });
    expect(setFavorite).toHaveBeenLastCalledWith(
      profile.serverUrl,
      profile.accessToken,
      profile.userId,
      'series-2',
      true,
    );
  });

  it('no episode detail route remains', () => {
    const fs = jest.requireActual('fs');
    const path = jest.requireActual('path');
    for (const file of [
      'src/navigation/index.tsx',
      'src/navigation/itemRoute.ts',
    ]) {
      const text: string = fs.readFileSync(
        path.join(__dirname, '..', file),
        'utf8',
      );
      expect(text).not.toMatch(/episode[D]etail|Episode[D]etailScreen/);
      expect(text).not.toMatch(/Item[D]etailScreen/);
    }
  });
});
