import React from 'react';
import {act, fireEvent, render, waitFor} from '@testing-library/react-native';

import {LiveTvScreen, nowAndNext} from '../src/screens/LiveTvScreen';
import {
  getAvailableLiveTvFilters,
  getGuidePrograms,
  getLiveTvChannels,
  getNextPrograms,
  getOnNowPrograms,
} from '../src/services/jellyfin/liveTv';
import {ServerProfile} from '../src/services/storage';

jest.mock('@amazon-devices/react-native-kepler', () => {
  const MockReact = require('react');
  const {View} = require('react-native');
  return {
    TVFocusGuideView: (props: Record<string, unknown>) =>
      MockReact.createElement(View, props),
    useTVEventHandler: jest.fn(),
  };
});

jest.mock('../src/services/jellyfin/liveTv', () => ({
  ...jest.requireActual('../src/services/jellyfin/liveTv'),
  canManageRecordings: jest.fn(async () => false),
  getAvailableLiveTvFilters: jest.fn(),
  getGuidePrograms: jest.fn(),
  getLiveTvChannels: jest.fn(),
  getNextPrograms: jest.fn(),
  getOnNowPrograms: jest.fn(),
}));

const profile = {
  accessToken: 'token',
  serverUrl: 'http://server',
  userId: 'user',
} as ServerProfile;

const now = Date.now();
const program = (id: string, name: string, start: number, end: number) => ({
  endTime: now + end * 60_000,
  id,
  name,
  startTime: now + start * 60_000,
});

const channel = {
  current: program('p1', 'Family Ties', -10, 20),
  id: 'ch-1',
  isFavorite: false,
  name: 'Family Ties Channel',
  number: '315',
};

beforeEach(() => {
  jest.clearAllMocks();
  (getAvailableLiveTvFilters as jest.Mock).mockResolvedValue(['all', 'movies']);
  (getLiveTvChannels as jest.Mock).mockResolvedValue({
    items: [channel],
    startIndex: 0,
    totalCount: 1,
  });
  (getNextPrograms as jest.Mock).mockResolvedValue({
    'ch-1': program('p2', 'Cheers', 20, 50),
  });
  (getOnNowPrograms as jest.Mock).mockResolvedValue([
    {...program('p1', 'Family Ties', -10, 20), channel},
  ]);
  (getGuidePrograms as jest.Mock).mockResolvedValue({
    'ch-1': [
      {...program('p1', 'Family Ties', -10, 20), overview: 'Alex runs.'},
      program('p2', 'Cheers', 20, 50),
    ],
  });
});

describe('LiveTvScreen', () => {
  it.each(['all', 'movies'])(
    'rolls over expired %s listings and tunes the new programme',
    async (filter) => {
      jest.useFakeTimers();
      try {
        const tune = jest.fn();
        const screen = render(
          <LiveTvScreen
            onBack={jest.fn()}
            onSelectChannel={tune}
            serverProfile={profile}
          />,
        );
        await screen.findByText('Family Ties');
        if (filter === 'movies') {
          fireEvent.press(screen.getByTestId('livetv-filter-movies'));
          await screen.findByText('Family Ties');
        }
        const current = program('p2', 'Cheers', 20, 50);
        (getOnNowPrograms as jest.Mock).mockResolvedValue([
          {...current, channel: {...channel, current}},
        ]);
        await act(async () => {
          jest.advanceTimersByTime(21 * 60000);
        });
        expect(screen.queryByText('Family Ties')).toBeNull();
        fireEvent.press(screen.getByTestId('home-card-on-now:p2'));
        expect(tune).toHaveBeenCalledWith(
          expect.objectContaining({current}),
          expect.any(Array),
        );
        expect(getOnNowPrograms).toHaveBeenCalledTimes(
          filter === 'all' ? 2 : 1,
        );
      } finally {
        jest.useRealTimers();
      }
    },
  );

  it('shows On Now cards and tunes the selected channel', async () => {
    const screen = render(
      <LiveTvScreen
        onBack={jest.fn()}
        onSelectChannel={jest.fn()}
        serverProfile={profile}
      />,
    );
    expect(await screen.findByTestId('home-card-on-now:p1')).toBeTruthy();
    expect(await screen.findByText('Family Ties')).toBeTruthy();
    expect(screen.getByText(/Family Ties Channel · Ends/)).toBeTruthy();
    expect(screen.getByText('1 channel')).toBeTruthy();
    expect(getOnNowPrograms).toHaveBeenCalledWith(
      expect.objectContaining({userId: 'user'}),
    );
  });

  it('tunes only channels in the selected category outside the recommendations', async () => {
    const tune = jest.fn();
    const movie = {
      ...channel,
      id: 'movie',
      current: program('film', 'Film', -5, 30),
    };
    const screen = render(
      <LiveTvScreen
        onBack={jest.fn()}
        onSelectChannel={tune}
        serverProfile={profile}
      />,
    );
    await screen.findByTestId('home-card-on-now:p1');
    (getLiveTvChannels as jest.Mock).mockResolvedValue({
      items: [movie],
      totalCount: 1,
      startIndex: 0,
    });
    fireEvent.press(screen.getByTestId('livetv-filter-movies'));
    fireEvent.press(await screen.findByTestId('home-card-on-now:film'));
    expect(screen.queryByTestId('home-card-on-now:p1')).toBeNull();
    expect(tune).toHaveBeenCalledWith(movie, [movie]);
  });

  it('explains missing guide data when channels exist', async () => {
    (getOnNowPrograms as jest.Mock).mockResolvedValue([]);
    const screen = render(
      <LiveTvScreen onBack={jest.fn()} serverProfile={profile} />,
    );
    expect(await screen.findByText('No guide information')).toBeTruthy();
  });

  it('keeps a recommendations failure out of the guide', async () => {
    (getOnNowPrograms as jest.Mock).mockRejectedValue(new Error('offline'));
    const screen = render(
      <LiveTvScreen onBack={jest.fn()} serverProfile={profile} />,
    );
    await screen.findByText('Unable to load channels.');
    fireEvent.press(screen.getByTestId('livetv-view-guide'));
    expect(screen.queryByText('Unable to load channels.')).toBeNull();
    fireEvent.press(screen.getByTestId('livetv-view-onNow'));
  });

  it('offers only the filters the server has channels for', async () => {
    const screen = render(
      <LiveTvScreen onBack={jest.fn()} serverProfile={profile} />,
    );

    expect(await screen.findByTestId('livetv-filter-movies')).toBeTruthy();
    expect(screen.queryByTestId('livetv-filter-sports')).toBeNull();

    fireEvent.press(screen.getByTestId('livetv-filter-movies'));

    await waitFor(() =>
      expect(getLiveTvChannels).toHaveBeenLastCalledWith(expect.anything(), {
        filter: 'movies',
      }),
    );
  });

  it('says so when a filter has no channels', async () => {
    (getOnNowPrograms as jest.Mock).mockResolvedValue([]);
    (getLiveTvChannels as jest.Mock).mockResolvedValue({
      items: [],
      startIndex: 0,
      totalCount: 0,
    });
    const screen = render(
      <LiveTvScreen onBack={jest.fn()} serverProfile={profile} />,
    );

    expect(
      await screen.findByText('This server has no channels yet.'),
    ).toBeTruthy();
  });

  it('shows the error when channels fail to load', async () => {
    (getLiveTvChannels as jest.Mock).mockRejectedValue(
      new Error('Server request failed 500: /LiveTv/Channels'),
    );
    const screen = render(
      <LiveTvScreen onBack={jest.fn()} serverProfile={profile} />,
    );

    await screen.findByTestId('home-card-on-now:p1');
    fireEvent.press(screen.getByTestId('livetv-view-guide'));
    expect(
      await screen.findByText('Server request failed 500: /LiveTv/Channels'),
    ).toBeTruthy();
    fireEvent.press(screen.getByTestId('livetv-view-onNow'));
  });

  it('hands the chosen channel to the caller', async () => {
    const onSelectChannel = jest.fn();
    const screen = render(
      <LiveTvScreen
        onBack={jest.fn()}
        onSelectChannel={onSelectChannel}
        serverProfile={profile}
      />,
    );

    fireEvent.press(await screen.findByTestId('home-card-on-now:p1'));

    expect(onSelectChannel).toHaveBeenCalledWith(
      expect.objectContaining({id: 'ch-1'}),
      [expect.objectContaining({id: 'ch-1'})],
    );

    // The view is remembered for next time; put it back for other tests.
    fireEvent.press(screen.getByTestId('livetv-view-guide'));
  });

  it('opens on the guide and plays the channel picked in it', async () => {
    const onSelectChannel = jest.fn();
    const screen = render(
      <LiveTvScreen
        onBack={jest.fn()}
        onSelectChannel={onSelectChannel}
        serverProfile={profile}
      />,
    );

    fireEvent.press(screen.getByTestId('livetv-view-guide'));
    expect(await screen.findByTestId('livetv-guide-screen')).toBeTruthy();
    await waitFor(() => expect(getGuidePrograms).toHaveBeenCalled());
    const grid = screen
      .getAllByTestId('native-host')
      .find((host) => typeof host.props.cellsData === 'string');
    expect(grid?.props.channelsData).toContain('Family Ties Channel');
    expect(grid?.props.cellsData).toContain('Cheers');
    const currentCellId = String(grid?.props.cellsData)
      .split('\n')
      .map((line) => line.split('\t'))
      .find(([, id]) => id?.includes(':p1:'))?.[1];
    expect(currentCellId).toBeTruthy();
    act(() => {
      grid?.props.onFocusProgram({
        nativeEvent: {cellId: currentCellId, channelIndex: 0, time: now},
      });
    });
    expect(await screen.findByText('Alex runs.')).toBeTruthy();
    act(() => {
      grid?.props.onSelectProgram({
        nativeEvent: {cellId: currentCellId, channelIndex: 0, time: now},
      });
    });

    expect(onSelectChannel).toHaveBeenCalledWith(
      expect.objectContaining({id: 'ch-1'}),
      [expect.objectContaining({id: 'ch-1'})],
    );
  });

  it('passes channel identity and logo into the native guide grid', async () => {
    (getLiveTvChannels as jest.Mock).mockResolvedValue({
      items: [{...channel, imageUrl: 'http://server/broken-logo'}],
      startIndex: 0,
      totalCount: 1,
    });
    const screen = render(
      <LiveTvScreen onBack={jest.fn()} serverProfile={profile} />,
    );

    fireEvent.press(screen.getByTestId('livetv-view-guide'));
    expect(await screen.findByTestId('livetv-guide-screen')).toBeTruthy();
    await waitFor(() => expect(getGuidePrograms).toHaveBeenCalled());
    const grid = screen
      .getAllByTestId('native-host')
      .find((host) => typeof host.props.channelsData === 'string');
    expect(grid?.props.channelsData).toContain('Family Ties Channel');
    expect(grid?.props.channelsData).toContain('http://server/broken-logo');
  });
});

describe('nowAndNext', () => {
  it('moves on to the next programme once the current one has ended', () => {
    const next = program('p2', 'Cheers', -5, 25);
    const ended = {...channel, current: program('p1', 'Old', -40, -5), next};

    expect(nowAndNext(ended, now)).toEqual({current: next, next: undefined});
  });

  it('keeps the current programme while it is still on', () => {
    const next = program('p2', 'Cheers', 20, 50);

    expect(nowAndNext({...channel, next}, now)).toEqual({
      current: channel.current,
      next,
    });
  });
});
