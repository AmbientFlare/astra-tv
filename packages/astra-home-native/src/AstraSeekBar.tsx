import React from 'react';
import type {StyleProp, ViewStyle} from 'react-native';
import AstraSeekBarNative from './AstraSeekBarSpec';

/** The seek bar's frame height in dp; the native layout is built on it. */
export const SEEKBAR_HEIGHT = 136;

export interface SeekBarThumb {
  thumbUrl: string;
  thumbX: number;
  thumbY: number;
  thumbW: number;
  thumbH: number;
  thumbSheetW: number;
  thumbSheetH: number;
}

export interface AstraSeekBarProps {
  positionSec: number;
  durationSec: number;
  /** The pending seek target; null or omitted for none. */
  previewSec?: number | null;
  bufferedSec?: number | null;
  /** Chapter start times in seconds. */
  chapterTicks?: readonly number[];
  variant?: 'full' | 'peek';
  focused?: boolean;
  targetLabel?: string;
  stepLabel?: string;
  /** From trickplayTile; null for no thumbnail. */
  thumb?: SeekBarThumb | null;
  /** True to drop the decoded sheets, for example while the bar is hidden. */
  releaseImages?: boolean;
  /** From encodePalette. */
  palette: string;
  style?: StyleProp<ViewStyle>;
}

const NO_THUMB: SeekBarThumb = {
  thumbUrl: '',
  thumbX: 0,
  thumbY: 0,
  thumbW: 0,
  thumbH: 0,
  thumbSheetW: 0,
  thumbSheetH: 0,
};

/**
 * The player's seek bar, its time labels and its thumbnail, drawn natively.
 * Position updates should come at most four times a second. It never takes
 * focus.
 */
const AstraSeekBarBase = ({
  positionSec,
  durationSec,
  previewSec,
  bufferedSec,
  chapterTicks,
  variant = 'full',
  focused = false,
  targetLabel,
  stepLabel,
  thumb,
  releaseImages = false,
  palette,
  style,
}: AstraSeekBarProps) => (
  <AstraSeekBarNative
    positionSec={positionSec}
    durationSec={durationSec}
    previewSec={previewSec ?? -1}
    bufferedSec={bufferedSec ?? -1}
    chapterTicks={(chapterTicks ?? []).join('|')}
    variant={variant}
    focused={focused}
    targetLabel={targetLabel ?? ''}
    stepLabel={stepLabel ?? ''}
    {...(thumb ?? NO_THUMB)}
    releaseImages={releaseImages}
    palette={palette}
    focusable={false}
    pointerEvents="none"
    style={[style, {height: SEEKBAR_HEIGHT}]}
  />
);

export const AstraSeekBar = React.memo(AstraSeekBarBase);
