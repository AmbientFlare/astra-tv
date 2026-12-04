import React from 'react';
import {act, render} from '@testing-library/react-native';
import {ControlsBar} from '../src/screens/PlayerScreen/PlayerPanels';
import {formatClockTime} from '../src/services/jellyfin/liveTv';

const bar = () => (
  <ControlsBar
    durationSeconds={3600}
    positionSeconds={600}
    seekInProgress={false}
    seekPreview={null}
    seekStepSeconds={10}
    statusText="Paused"
    title="Film"
  />
);

describe('player wall clock', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 11, 4, 21, 5, 30));
  });
  afterEach(() => jest.useRealTimers());

  it('shows the time of day with the controls, and keeps it current while paused', () => {
    const view = render(bar());
    const clock = () => view.getByTestId('player-wall-clock');
    expect(clock().props.children).toBe(
      formatClockTime(new Date(2026, 11, 4, 21, 5).getTime()),
    );

    // Nothing else re-renders a paused player, so the clock ticks itself.
    act(() => {
      jest.advanceTimersByTime(31_000);
    });
    expect(clock().props.children).toBe(
      formatClockTime(new Date(2026, 11, 4, 21, 6).getTime()),
    );
    view.unmount();
  });

  it('stays clear of a panel at the top of the screen', () => {
    const view = render(
      <ControlsBar
        durationSeconds={3600}
        positionSeconds={600}
        seekInProgress={false}
        seekPreview={null}
        seekStepSeconds={10}
        statusText="Paused"
        title="Film"
        titleVisible={false}
      />,
    );
    expect(view.queryByTestId('player-wall-clock')).toBeNull();
    view.unmount();
  });
});
