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

const source = (id: string, MediaStreams: any[] = []) => ({
  Id: id,
  Name: `Cut ${id}`,
  MediaStreams,
});

const audio = (Index: number) => ({
  Type: 'Audio',
  Index,
  Codec: 'aac',
  Channels: 2,
  Language: 'eng',
  DisplayTitle: `Audio ${Index}`,
});

const subtitle = (Index: number) => ({
  Type: 'Subtitle',
  Index,
  Codec: 'subrip',
  Language: 'eng',
  DisplayTitle: `Subs ${Index}`,
});

const series = () =>
  ({id: 'series-1', name: 'Sample Show', type: 'Series'} as JellyfinMediaItem);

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

// The list carries a source without its streams, as the real list does.
const episode = (s: number, n: number) =>
  ({
    id: `e${s}${n}`,
    name: `Sample Episode ${s}${n}`,
    type: 'Episode',
    seriesId: 'series-1',
    seasonId: `s${s}`,
    parentId: `s${s}`,
    parentIndexNumber: s,
    indexNumber: n,
    mediaSources: [{Id: 'v1', Name: 'Cut v1'}],
  } as JellyfinMediaItem);

const settle = async () => {
  await act(async () => {
    for (let turn = 0; turn < 14; turn += 1) {
      await Promise.resolve();
    }
  });
};

/** Opens the page; `details` is what the one-episode fetch returns, by id. */
const open = async (
  details: Record<string, Partial<JellyfinMediaItem>> = {},
  hold?: Promise<void>,
) => {
  const list = [episode(1, 1), episode(1, 2), episode(2, 1), episode(2, 2)];
  (getItemDetails as jest.Mock).mockImplementation(
    async (_url, _token, _user, id: string) => {
      if (id === 'series-1') {
        return series();
      }
      await hold;
      return {...list.find((entry) => entry.id === id), ...details[id]};
    },
  );
  (getSeasons as jest.Mock).mockResolvedValue([season(1), season(2)]);
  (getEpisodes as jest.Mock).mockImplementation(
    async (_url, _token, _user, _series, seasonId?: string) =>
      seasonId ? list.filter((entry) => entry.seasonId === seasonId) : list,
  );
  const onPlay = jest.fn();
  const screen = render(
    <SeriesScreen
      seriesId="series-1"
      onPlay={onPlay}
      onSelectItem={jest.fn()}
      onSelectPerson={jest.fn()}
      serverProfile={profile}
    />,
  );
  await settle();
  return {screen, onPlay};
};

const full = [audio(1), audio(2), subtitle(3)];

beforeEach(() => {
  jest.resetAllMocks();
  (useKeplerBackHandler as jest.Mock).mockReturnValue({
    addEventListener: jest.fn(() => ({remove: jest.fn()})),
  });
  (getSeriesNextUp as jest.Mock).mockResolvedValue(null);
  (getSimilarItems as jest.Mock).mockResolvedValue([]);
  mockPicks.clear();
});

describe('SeriesScreen tracks', () => {
  it('shows Source for the start episode, with one source', async () => {
    const {screen} = await open({e11: {mediaSources: [source('v1')]}});
    expect(screen.getByTestId('series-source-button')).toBeTruthy();
    expect(screen.getByLabelText('Source')).toBeTruthy();
    expect(getItemDetails).toHaveBeenCalledWith(
      profile.serverUrl,
      profile.accessToken,
      profile.userId,
      'e11',
    );
  });

  it('fetches the start episode once', async () => {
    await open({e11: {mediaSources: [source('v1')]}});
    const asked = (getItemDetails as jest.Mock).mock.calls.filter(
      (call) => call[3] === 'e11',
    );
    expect(asked).toHaveLength(1);
  });

  it('Audio hides with one audio track and shows with two', async () => {
    const one = await open({e11: {mediaSources: [source('v1', [audio(1)])]}});
    expect(one.screen.queryByTestId('series-audio-button')).toBeNull();
    one.screen.unmount();

    const two = await open({e11: {mediaSources: [source('v1', full)]}});
    expect(two.screen.getByTestId('series-audio-button')).toBeTruthy();
  });

  it('Subtitles hides with none and shows with one', async () => {
    const none = await open({
      e11: {mediaSources: [source('v1', [audio(1)])]},
    });
    expect(none.screen.queryByTestId('series-subtitles-button')).toBeNull();
    none.screen.unmount();

    const one = await open({e11: {mediaSources: [source('v1', full)]}});
    expect(one.screen.getByTestId('series-subtitles-button')).toBeTruthy();
  });

  it('keeps the buttons hidden until the episode details have loaded', async () => {
    let release: () => void = () => undefined;
    const hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    const {screen} = await open(
      {e11: {mediaSources: [source('v1', full)]}},
      hold,
    );
    expect(screen.getByTestId('resume-pill')).toBeTruthy();
    expect(screen.queryByTestId('series-source-button')).toBeNull();
    expect(screen.queryByTestId('series-audio-button')).toBeNull();

    await act(async () => {
      release();
    });
    await settle();
    expect(screen.getByTestId('series-source-button')).toBeTruthy();
    expect(screen.getByTestId('series-audio-button')).toBeTruthy();
  });

  it('subtitles Off then Resume plays the start episode with -1; the pick does not play', async () => {
    const {screen, onPlay} = await open({
      e11: {mediaSources: [source('v1', full)]},
    });
    fireEvent.press(screen.getByTestId('series-subtitles-button'));
    await act(async () => {
      fireEvent.press(screen.getByTestId('subtitle-option--1'));
    });
    expect(screen.queryByTestId('version-picker')).toBeNull();
    expect(onPlay).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.press(screen.getByTestId('resume-pill'));
    });
    expect(onPlay).toHaveBeenCalledWith(expect.objectContaining({id: 'e11'}), {
      mediaSourceId: 'v1',
      subtitleStreamIndex: -1,
    });
  });

  it('an audio pick then Resume passes audioStreamIndex', async () => {
    const {screen, onPlay} = await open({
      e11: {mediaSources: [source('v1', full)]},
    });
    fireEvent.press(screen.getByTestId('series-audio-button'));
    await act(async () => {
      fireEvent.press(screen.getByTestId('audio-option-2'));
    });
    expect(onPlay).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.press(screen.getByTestId('resume-pill'));
    });
    expect(onPlay).toHaveBeenCalledWith(expect.objectContaining({id: 'e11'}), {
      mediaSourceId: 'v1',
      audioStreamIndex: 2,
    });
  });

  it('another source clears the audio and subtitle choices and is saved', async () => {
    const {screen, onPlay} = await open({
      e11: {mediaSources: [source('v1', full), source('v2', full)]},
    });
    fireEvent.press(screen.getByTestId('series-audio-button'));
    await act(async () => {
      fireEvent.press(screen.getByTestId('audio-option-2'));
    });
    fireEvent.press(screen.getByTestId('series-subtitles-button'));
    await act(async () => {
      fireEvent.press(screen.getByTestId('subtitle-option-3'));
    });
    fireEvent.press(screen.getByTestId('series-source-button'));
    await act(async () => {
      fireEvent.press(screen.getByTestId('version-option-v2'));
    });
    expect(await readVersionPick('e11')).toBe('v2');
    expect(onPlay).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.press(screen.getByTestId('resume-pill'));
    });
    // The remembered pick answers the version prompt: it does not open.
    expect(screen.queryByTestId('version-picker')).toBeNull();
    expect(onPlay).toHaveBeenCalledWith(expect.objectContaining({id: 'e11'}), {
      mediaSourceId: 'v2',
    });
  });

  it('Random and Shuffle ignore the choices', async () => {
    const {screen, onPlay} = await open({
      e11: {mediaSources: [source('v1', full)]},
    });
    fireEvent.press(screen.getByTestId('series-subtitles-button'));
    await act(async () => {
      fireEvent.press(screen.getByTestId('subtitle-option--1'));
    });

    await act(async () => {
      fireEvent.press(screen.getByTestId('series-shuffle-button'));
    });
    await settle();
    const shuffle = onPlay.mock.calls[0][1];
    expect(shuffle).toEqual({shuffleIds: expect.any(Array)});

    onPlay.mockClear();
    await act(async () => {
      fireEvent.press(screen.getByTestId('series-random-button'));
    });
    await settle();
    const random = onPlay.mock.calls[0]?.[1] ?? {};
    expect(random.subtitleStreamIndex).toBeUndefined();
    expect(random.audioStreamIndex).toBeUndefined();
  });
});
