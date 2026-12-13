import React from 'react';
import type {StyleProp, ViewStyle} from 'react-native';
import AstraSplashNative from './AstraSplashSpec';

/**
 * The launch picture with a localized caption, drawn natively so it matches
 * the system splash pixel for pixel: the 1920 x 1080 picture is scaled to the
 * view from its top-left corner, with no tint and no letterbox. The caption
 * sits in the dark band under the "Ad Astra per Aspera" line, which is part of
 * the picture. `shown={false}` fades it out, frees the picture and reports
 * `onHidden`.
 */
export interface AstraSplashProps {
  source: string;
  caption: string;
  shown: boolean;
  onShown?: () => void;
  onHidden?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const Base = ({
  source,
  caption,
  shown,
  onShown,
  onHidden,
  style,
  testID,
}: AstraSplashProps) => (
  <AstraSplashNative
    source={source}
    caption={caption}
    shown={shown}
    {...(onShown ? {onShown: () => onShown()} : {})}
    {...(onHidden ? {onHidden: () => onHidden()} : {})}
    focusable={false}
    pointerEvents="none"
    style={style}
    testID={testID}
  />
);

export const AstraSplash = React.memo(Base);
