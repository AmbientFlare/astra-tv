import React, {createRef} from 'react';
import {act, fireEvent, render} from '@testing-library/react-native';
import {AstraGuideGrid, guideGridCommands} from '@astra/home-native';
import type {
  AstraGuideGridHandle,
  GuideGridCell,
  GuideGridChannel,
  GuideGridTimeLabel,
} from '@astra/home-native';

const channels: GuideGridChannel[] = [
  {
    id: 'ch-1',
    number: '2.1',
    name: 'Sample Channel',
    logoUrl: 'https://x/logo',
  },
];
const cells: GuideGridCell[] = [
  {
    id: 'cell-1',
    channelId: 'ch-1',
    start: 1000,
    end: 2000,
    title: 'Sample Program',
    isGap: false,
  },
];
const timeLabels: GuideGridTimeLabel[] = [{time: 1000, label: '12:00 PM'}];

const handlers = () => ({
  onFocusProgram: jest.fn(),
  onSelectProgram: jest.fn(),
  onNeedRange: jest.fn(),
  onExit: jest.fn(),
});

describe('AstraGuideGrid', () => {
  afterEach(() => jest.restoreAllMocks());

  it('serializes channel, cell and explicit ruler data for the native view', () => {
    const screen = render(
      <AstraGuideGrid
        channels={[
          ...channels,
          {id: 'ch\t2', number: '3\n', name: 'Another\tChannel'},
        ]}
        cells={[
          ...cells,
          {...cells[0], id: 'gap-1', title: 'No\ninformation', isGap: true},
        ]}
        timeLabels={[...timeLabels, {time: 2000, label: '1\tPM'}]}
        windowStart={1000}
        windowEnd={3000}
        now={1500}
        accent="#7B61FF"
        initialChannelId="ch-1"
        onFocusProgram={jest.fn()}
        onSelectProgram={jest.fn()}
        onNeedRange={jest.fn()}
        onExit={jest.fn()}
      />,
    );
    const props = screen.getByTestId('native-host').props;
    expect(props.channelsData.split('\n')).toEqual([
      'ch-1\t2.1\tSample Channel\thttps://x/logo',
      'ch 2\t3 \tAnother Channel\t',
    ]);
    expect(props.cellsData.split('\n')).toEqual([
      'ch-1\tcell-1\t1000\t2000\tSample Program\t0',
      'ch-1\tgap-1\t1000\t2000\tNo information\t1',
    ]);
    expect(props.timeLabelsData).toBe('1000\t12:00 PM\n2000\t1 PM');
    expect(props.windowStart).toBe(1000);
    expect(props.windowEnd).toBe(3000);
    expect(props.now).toBe(1500);
    expect(props.accent).toBe('#7B61FF');
    expect(props.initialChannelId).toBe('ch-1');
    expect(props.focusable).toBe(true);
    expect(props.dpWidth).toBe(0);
  });

  it('tracks width in dp and forwards an optional layout handler', () => {
    const onLayout = jest.fn();
    const screen = render(
      <AstraGuideGrid
        channels={channels}
        cells={cells}
        timeLabels={timeLabels}
        windowStart={1000}
        windowEnd={2000}
        now={1500}
        accent="#00A4DC"
        onLayout={onLayout}
        onFocusProgram={jest.fn()}
        onSelectProgram={jest.fn()}
        onNeedRange={jest.fn()}
        onExit={jest.fn()}
      />,
    );
    const host = screen.getByTestId('native-host');
    fireEvent(host, 'layout', {
      nativeEvent: {layout: {width: 777, height: 360, x: 0, y: 0}},
    });
    expect(onLayout).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('native-host').props.dpWidth).toBe(777);
  });

  it('passes native events to JS callbacks with their payloads', () => {
    const h = handlers();
    const host = render(
      <AstraGuideGrid
        channels={channels}
        cells={cells}
        timeLabels={timeLabels}
        windowStart={1000}
        windowEnd={2000}
        now={1500}
        accent="#7B61FF"
        {...h}
      />,
    ).getByTestId('native-host');
    const program = {cellId: 'cell-1', channelIndex: 0, time: 1200};
    const range = {
      channelStart: 0,
      channelEnd: 20,
      timeStart: 1000,
      timeEnd: 2000,
    };
    fireEvent(host, 'onFocusProgram', {nativeEvent: program});
    fireEvent(host, 'onSelectProgram', {nativeEvent: program});
    fireEvent(host, 'onNeedRange', {nativeEvent: range});
    fireEvent(host, 'onExit', {nativeEvent: {direction: 'up'}});
    expect(h.onFocusProgram).toHaveBeenCalledWith(program);
    expect(h.onSelectProgram).toHaveBeenCalledWith(program);
    expect(h.onNeedRange).toHaveBeenCalledWith(range);
    expect(h.onExit).toHaveBeenCalledWith('up');
  });

  it('exposes the native focus command through its handle', () => {
    const focus = jest.spyOn(guideGridCommands, 'focus');
    const ref = createRef<AstraGuideGridHandle>();
    render(
      <AstraGuideGrid
        ref={ref}
        channels={channels}
        cells={cells}
        timeLabels={timeLabels}
        windowStart={1000}
        windowEnd={2000}
        now={1500}
        accent="#7B61FF"
        onFocusProgram={jest.fn()}
        onSelectProgram={jest.fn()}
        onNeedRange={jest.fn()}
        onExit={jest.fn()}
      />,
    );
    act(() => ref.current?.focus());
    expect(focus).toHaveBeenCalledTimes(1);
    expect(focus.mock.calls[0][0]).toBeTruthy();
  });
});
