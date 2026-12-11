import React from 'react';
import type {StyleProp, ViewStyle} from 'react-native';
import AstraPlayerPromptNative from './AstraPlayerPromptSpec';

export interface AstraPlayerPromptProps {
  /** From promptViewProps; '' for no prompt. */
  model: string;
  /** The focused button; -1 or omitted for none. */
  focusIndex?: number;
  /** The Up next line drains over this long; 0 or omitted for no line. */
  progressMs?: number;
  /** From encodePalette. */
  palette: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * The player's prompts (credits, Up next, stop, connection lost, startup
 * error, sleeping, handoff), drawn natively. It fills its parent, draws
 * nothing for an empty model and never takes focus.
 */
const AstraPlayerPromptBase = ({
  model,
  focusIndex = -1,
  progressMs = 0,
  palette,
  style,
}: AstraPlayerPromptProps) => (
  <AstraPlayerPromptNative
    model={model}
    focusIndex={focusIndex}
    progressMs={progressMs}
    palette={palette}
    focusable={false}
    pointerEvents="none"
    style={style}
  />
);

export const AstraPlayerPrompt = React.memo(AstraPlayerPromptBase);
