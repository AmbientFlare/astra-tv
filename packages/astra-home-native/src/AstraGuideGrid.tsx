import React, {forwardRef, useImperativeHandle, useRef, useState} from 'react';
import type {
  LayoutChangeEvent,
  NativeSyntheticEvent,
  StyleProp,
  ViewStyle,
} from 'react-native';
import AstraGuideGridNative from './AstraGuideGridSpec';
import {guideGridCommands} from './AstraGuideGridCommands';

export interface GuideGridChannel {
  id: string;
  number?: string;
  name: string;
  logoUrl?: string;
}

export interface GuideGridCell {
  id: string;
  channelId: string;
  start: number;
  end: number;
  title: string;
  isGap: boolean;
}

export interface GuideGridTimeLabel {
  time: number;
  label: string;
}

export interface GuideGridProgramEvent {
  cellId: string;
  channelIndex: number;
  time: number;
}

export interface GuideGridRangeEvent {
  channelStart: number;
  channelEnd: number;
  timeStart: number;
  timeEnd: number;
}

export type GuideGridExitDirection = 'up' | 'left';

export interface AstraGuideGridProps {
  channels: readonly GuideGridChannel[];
  cells: readonly GuideGridCell[];
  timeLabels: readonly GuideGridTimeLabel[];
  windowStart: number;
  windowEnd: number;
  now: number;
  accent: string;
  initialChannelId?: string;
  hasTVPreferredFocus?: boolean;
  onFocusProgram(event: GuideGridProgramEvent): void;
  onSelectProgram(event: GuideGridProgramEvent): void;
  onNeedRange(event: GuideGridRangeEvent): void;
  onExit(direction: GuideGridExitDirection): void;
  onLayout?: (event: LayoutChangeEvent) => void;
  style?: StyleProp<ViewStyle>;
}

export interface AstraGuideGridHandle {
  focus(): void;
}

const clean = (value: string) => value.replace(/[\t\n\r]+/g, ' ');

export const serialiseGuideChannels = (channels: readonly GuideGridChannel[]) =>
  channels
    .map((channel) =>
      [channel.id, channel.number ?? '', channel.name, channel.logoUrl ?? '']
        .map(clean)
        .join('\t'),
    )
    .join('\n');

export const serialiseGuideCells = (cells: readonly GuideGridCell[]) =>
  cells
    .map((cell) =>
      [
        cell.channelId,
        cell.id,
        String(cell.start),
        String(cell.end),
        cell.title,
        cell.isGap ? '1' : '0',
      ]
        .map(clean)
        .join('\t'),
    )
    .join('\n');

export const serialiseGuideTimeLabels = (
  labels: readonly GuideGridTimeLabel[],
) => labels.map(({time, label}) => `${time}\t${clean(label)}`).join('\n');

const programEvent = (event: NativeSyntheticEvent<GuideGridProgramEvent>) =>
  event.nativeEvent;

export const AstraGuideGrid = forwardRef<
  AstraGuideGridHandle,
  AstraGuideGridProps
>(function AstraGuideGrid(
  {
    channels,
    cells,
    timeLabels,
    windowStart,
    windowEnd,
    now,
    accent,
    initialChannelId = '',
    hasTVPreferredFocus,
    onFocusProgram,
    onSelectProgram,
    onNeedRange,
    onExit,
    onLayout,
    style,
  },
  ref,
) {
  const host = useRef<React.ElementRef<typeof AstraGuideGridNative>>(null);
  const [dpWidth, setDpWidth] = useState(0);
  useImperativeHandle(
    ref,
    () => ({
      focus: () => {
        if (host.current) guideGridCommands.focus(host.current);
      },
    }),
    [],
  );

  const handleLayout = (event: LayoutChangeEvent) => {
    setDpWidth(event.nativeEvent.layout.width);
    onLayout?.(event);
  };

  return (
    <AstraGuideGridNative
      ref={host}
      channelsData={serialiseGuideChannels(channels)}
      cellsData={serialiseGuideCells(cells)}
      timeLabelsData={serialiseGuideTimeLabels(timeLabels)}
      windowStart={windowStart}
      windowEnd={windowEnd}
      now={now}
      accent={accent}
      initialChannelId={initialChannelId}
      dpWidth={dpWidth}
      hasTVPreferredFocus={hasTVPreferredFocus}
      focusable
      onLayout={handleLayout}
      onFocusProgram={(event) => onFocusProgram(programEvent(event))}
      onSelectProgram={(event) => onSelectProgram(programEvent(event))}
      onNeedRange={(event) => onNeedRange(event.nativeEvent)}
      onExit={(event) => onExit(event.nativeEvent.direction)}
      style={style}
    />
  );
});
