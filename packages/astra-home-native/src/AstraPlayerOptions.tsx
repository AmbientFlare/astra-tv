import React from 'react';
import type {StyleProp, ViewStyle} from 'react-native';
import AstraPlayerOptionsNative from './AstraPlayerOptionsSpec';

export interface AstraPlayerOptionsProps {
  /** From optionsViewProps: the pop-up's contents as one string. */
  model: string;
  /** The focused column, or -1 for none. */
  focusColumn: number;
  /** The focused row in that column, or -1 for none. */
  focusRow: number;
  /** From encodePalette. */
  palette: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * The Menu pop-up (Playback Options), drawn natively. Give it the full
 * screen: it places its panel at top 22 dp, left and right 26 dp, and sizes
 * the panel to its contents. Display only: it never takes focus, and each
 * column scrolls on its own to keep the focused row in view.
 */
const AstraPlayerOptionsBase = ({
  model,
  focusColumn,
  focusRow,
  palette,
  style,
}: AstraPlayerOptionsProps) => (
  <AstraPlayerOptionsNative
    model={model}
    focusColumn={focusColumn}
    focusRow={focusRow}
    palette={palette}
    focusable={false}
    pointerEvents="none"
    style={style}
  />
);

export const AstraPlayerOptions = React.memo(AstraPlayerOptionsBase);
