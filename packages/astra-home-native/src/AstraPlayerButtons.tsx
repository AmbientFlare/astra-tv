import React from 'react';
import type {StyleProp, ViewStyle} from 'react-native';
import AstraPlayerButtonsNative from './AstraPlayerButtonsSpec';

/** The row's frame height in dp; the native layout is built on it. */
export const BUTTONS_HEIGHT = 80;

export interface PlayerButtonItem {
  /** skipBack, playPause, skipForward, audioSubs, chapters, next or options. */
  id: string;
  /** Shown under the button while it has focus. */
  label: string;
}

export interface AstraPlayerButtonsProps {
  buttons: readonly PlayerButtonItem[];
  /** Index into `buttons`; -1 or omitted draws no focus. */
  focusIndex?: number;
  paused?: boolean;
  seekStepSec?: number;
  /** From encodePalette. */
  palette: string;
  style?: StyleProp<ViewStyle>;
}

/** 'id:label' items joined with '|'. '|' can't appear in a label. */
export const encodeButtons = (buttons: readonly PlayerButtonItem[]): string =>
  buttons
    .map(
      ({id, label}) =>
        `${id.replace(/[|:]/g, '')}:${label.replace(/\|/g, '/')}`,
    )
    .join('|');

/**
 * The player's button row, drawn natively: Skip back, Play/Pause and Skip
 * forward in the middle, the other buttons at the right. Display only; the
 * overlay's dispatcher owns focus and passes `focusIndex`.
 */
const AstraPlayerButtonsBase = ({
  buttons,
  focusIndex = -1,
  paused = false,
  seekStepSec = 0,
  palette,
  style,
}: AstraPlayerButtonsProps) => (
  <AstraPlayerButtonsNative
    buttons={encodeButtons(buttons)}
    focusIndex={focusIndex}
    paused={paused}
    seekStepSec={seekStepSec}
    palette={palette}
    focusable={false}
    pointerEvents="none"
    style={[style, {height: BUTTONS_HEIGHT}]}
  />
);

export const AstraPlayerButtons = React.memo(AstraPlayerButtonsBase);
