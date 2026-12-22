import React from 'react';
import type {StyleProp, ViewStyle} from 'react-native';
import AstraPlayerChromeNative from './AstraPlayerChromeSpec';

export type ChromeHoldKind = 'startOver' | 'next' | 'upNext';

export interface AstraPlayerChromeProps {
  title?: string;
  subtitle?: string;
  statusText?: string;
  showTop: boolean;
  showBottom: boolean;
  hold?: {kind: ChromeHoldKind; fillMs: number; label: string} | null;
  /** A short notice, such as "No next episode". */
  notice?: string | null;
  /** From encodePalette. */
  palette: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * The player's top and bottom bands, the hold ring and the notice, drawn
 * natively. It fills its parent, draws nothing it was not told to and never
 * takes focus.
 */
const AstraPlayerChromeBase = ({
  title,
  subtitle,
  statusText,
  showTop,
  showBottom,
  hold,
  notice,
  palette,
  style,
}: AstraPlayerChromeProps) => (
  <AstraPlayerChromeNative
    title={title ?? ''}
    subtitle={subtitle ?? ''}
    statusText={statusText ?? ''}
    showTop={showTop}
    showBottom={showBottom}
    holdKind={hold?.kind ?? ''}
    holdFillMs={hold?.fillMs ?? 0}
    holdLabel={hold?.label ?? ''}
    notice={notice ?? ''}
    palette={palette}
    focusable={false}
    pointerEvents="none"
    style={style}
  />
);

export const AstraPlayerChrome = React.memo(AstraPlayerChromeBase);
