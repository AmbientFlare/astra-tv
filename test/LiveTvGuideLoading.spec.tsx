import React from 'react';
import {act, render} from '@testing-library/react-native';

import {LiveTvGuide} from '../src/screens/LiveTvScreen/LiveTvGuide';
import {getGuidePrograms, LiveTvChannel} from '../src/services/jellyfin/liveTv';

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
  getGuidePrograms: jest.fn(),
}));

const session = {accessToken: 'token', serverUrl: 'http://server', userId: 'u'};
const now = Date.parse('2026-11-09T18:10:00Z');

const channelAt = (index: number): LiveTvChannel => ({
  id: `ch-${index}`,
  isFavorite: false,
  name: `Channel ${index}`,
  number: `${index}`,
});

const guideFor = (ids: string[]) =>
  Object.fromEntries(
    ids.map((id) => [
      id,
      [
        {
          endTime: now + 20 * 60_000,
          id: `p-${id}`,
          name: `Show on ${id}`,
          startTime: now - 10 * 60_000,
        },
      ],
    ]),
  );

const renderGuide = (channels: LiveTvChannel[]) =>
  render(
    <LiveTvGuide
      channels={channels}
      now={now}
      onNeedMore={jest.fn()}
      onSelectChannel={jest.fn()}
      session={session}
    />,
  );

const flush = async () => {
  for (let turn = 0; turn < 10; turn++) {
    await Promise.resolve();
  }
};

const requestsFor = (id: string) =>
  (getGuidePrograms as jest.Mock).mock.calls.filter(([, ids]) =>
    ids.includes(id),
  ).length;

const serializedCells = (screen: ReturnType<typeof render>) =>
  screen
    .getAllByTestId('native-host')
    .map((host) => String(host.props.cellsData ?? ''))
    .find(Boolean) ?? '';

describe('LiveTvGuide loading', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    jest.setSystemTime(now);
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('asks again for a block that failed, and fills it in', async () => {
    (getGuidePrograms as jest.Mock)
      .mockRejectedValueOnce(new Error('offline'))
      .mockImplementation(async (_session, ids: string[]) => guideFor(ids));

    const screen = renderGuide([channelAt(1)]);
    await act(flush);

    expect(requestsFor('ch-1')).toBe(1);
    // Still waiting on the retry, so not yet called empty.
    expect(serializedCells(screen)).not.toContain('Show on ch-1');
    expect(serializedCells(screen)).not.toContain('No information');

    await act(async () => {
      jest.advanceTimersByTime(4000);
      await flush();
    });

    expect(requestsFor('ch-1')).toBe(2);
    expect(serializedCells(screen)).toContain('Show on ch-1');
  });

  it('gives up on a server that stays down, without looping', async () => {
    (getGuidePrograms as jest.Mock).mockRejectedValue(new Error('offline'));

    const screen = renderGuide([channelAt(1)]);
    await act(flush);
    await act(async () => {
      jest.advanceTimersByTime(4000);
      await flush();
    });
    await act(async () => {
      jest.advanceTimersByTime(15000);
      await flush();
    });

    expect(requestsFor('ch-1')).toBe(3);
    expect(serializedCells(screen)).toContain('No guide information');

    await act(async () => {
      jest.advanceTimersByTime(10 * 60_000);
      await flush();
    });

    expect(requestsFor('ch-1')).toBe(3);
  });

  it('stops retrying once the guide has gone', async () => {
    (getGuidePrograms as jest.Mock).mockRejectedValue(new Error('offline'));

    const screen = renderGuide([channelAt(1)]);
    await act(flush);
    screen.unmount();
    await act(async () => {
      jest.advanceTimersByTime(60_000);
      await flush();
    });

    expect(requestsFor('ch-1')).toBe(1);
  });

  it('drops the guide for channels that are no longer near the screen', async () => {
    (getGuidePrograms as jest.Mock).mockImplementation(
      async (_session, ids: string[]) => guideFor(ids),
    );
    const first = [channelAt(1)];
    const second = [channelAt(2)];

    const screen = renderGuide(first);
    await act(flush);
    expect(requestsFor('ch-1')).toBe(1);

    const guide = (channels: LiveTvChannel[]) => (
      <LiveTvGuide
        channels={channels}
        now={now}
        onNeedMore={jest.fn()}
        onSelectChannel={jest.fn()}
        session={session}
      />
    );
    screen.rerender(guide(second));
    await act(flush);
    expect(requestsFor('ch-2')).toBe(1);

    // Back on the first list: its guide was dropped, so it is fetched again.
    screen.rerender(guide(first));
    await act(flush);
    expect(requestsFor('ch-1')).toBe(2);
    expect(serializedCells(screen)).toContain('Show on ch-1');
  });

  it('slides the serialized channel and time window when native focus moves far', async () => {
    const manyChannels = Array.from({length: 100}, (_, index) =>
      channelAt(index),
    );
    (getGuidePrograms as jest.Mock).mockImplementation(
      async (_session, ids: string[]) => guideFor(ids),
    );
    const screen = renderGuide(manyChannels);
    await act(flush);

    const nativeGrid = () =>
      screen
        .getAllByTestId('native-host')
        .find((host) => typeof host.props.cellsData === 'string')!;
    expect(nativeGrid().props.cellsData).toContain('ch-0');
    expect(nativeGrid().props.channelsData).toContain('ch-99');

    act(() => {
      nativeGrid().props.onNeedRange({
        nativeEvent: {
          channelStart: 50,
          channelEnd: 100,
          timeStart: now + 12 * 60 * 60_000,
          timeEnd: now + 15 * 60 * 60_000,
        },
      });
    });
    await act(flush);

    const visibleCells = String(nativeGrid().props.cellsData);
    expect(visibleCells).toContain('ch-80');
    expect(visibleCells).not.toContain('ch-0');
    expect(visibleCells.split('\n').length).toBeLessThanOrEqual(28);
    // The native channel index map remains the full accumulated channel list.
    expect(nativeGrid().props.channelsData).toContain('ch-0');
    expect(nativeGrid().props.channelsData).toContain('ch-99');
    expect(requestsFor('ch-80')).toBe(1);
    expect(requestsFor('ch-0')).toBe(1);
  });
});
