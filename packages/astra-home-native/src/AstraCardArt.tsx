import React from 'react';
import type {StyleProp, ViewStyle} from 'react-native';
import AstraCardArtNative from './AstraCardArtSpec';

export interface AstraCardArtProps {
  imageUrl?: string;
  width: number;
  height: number;
  focused: boolean;
  accent: string;
  /** Watched fraction, 0..1. Leave out for no bar. */
  progress?: number;
  /** Top-left pill, for example 'S02E04'. */
  cornerPill?: string;
  /** Top-right pill, for example '3' or '4K'. */
  countPill?: string;
  blurred?: boolean;
  /** Shown while the image loads, and if it never does. */
  placeholderColor?: string;
  /**
   * 'posterOnBlur' fits the whole image and fills the rest with a blurred,
   * faded copy of fillUrl (a small version of the same art).
   */
  fit?: 'cover' | 'posterOnBlur';
  fillUrl?: string;
  /** Darkens the art, for the sliver beside the selection. */
  dim?: boolean;
  /** Enables rate-limited native card counters; off by default. */
  diagnosticsEnabled?: boolean;
  onCardMetrics?: React.ComponentProps<
    typeof AstraCardArtNative
  >['onCardMetrics'];
  style?: StyleProp<ViewStyle>;
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/**
 * Card artwork drawn natively: the image, a progress bar, two pills, a blur
 * for spoiler protection and the focus scale, outline and shadow.
 */
const AstraCardArtBase = ({
  width,
  height,
  progress,
  style,
  ...rest
}: AstraCardArtProps) => (
  <AstraCardArtNative
    {...rest}
    {...(progress === undefined ? {} : {progress: clamp01(progress)})}
    dpWidth={width}
    style={[style, {width, height}]}
  />
);

export const AstraCardArt = React.memo(AstraCardArtBase);

/** Asks the server for artwork at twice the drawn size, for a sharp 1080p TV. */
export const cardImageUrl = (
  base: string,
  dpWidth: number,
  dpHeight: number,
): string => {
  const fragmentIndex = base.indexOf('#');
  const fragment = fragmentIndex === -1 ? '' : base.slice(fragmentIndex);
  const url = fragmentIndex === -1 ? base : base.slice(0, fragmentIndex);
  const queryIndex = url.indexOf('?');
  const path = queryIndex === -1 ? url : url.slice(0, queryIndex);
  const query = queryIndex === -1 ? '' : url.slice(queryIndex + 1);
  const size =
    /^(?:fillwidth|fillheight|maxwidth|maxheight|width|height|quality)=/i;
  const existing = query
    .split('&')
    .filter((param) => param && !size.test(param));
  const params = `fillWidth=${Math.round(dpWidth * 2)}&fillHeight=${Math.round(
    dpHeight * 2,
  )}&quality=80`;
  return `${path}?${[...existing, params].join('&')}${fragment}`;
};
