import React from 'react';
import {Image, StyleSheet} from 'react-native';
import {AstraSplash} from '@astra/home-native';

// Required from src/ so Metro bundles it once, next to the JS bundle.
const SPLASH_IMAGE = require('../assets/splash_1080.jpg');

let splashUri: string | null = null;
const splashSource = (): string =>
  (splashUri ??= Image.resolveAssetSource(SPLASH_IMAGE).uri);

export interface LaunchSplashProps {
  /** Empty until the launch knows which flow it is in. */
  caption: string;
  shown: boolean;
  onShown?: () => void;
  onHidden?: () => void;
}

/**
 * The launch picture over the whole app, the same pixels as the system
 * splash, with a localized caption under the motto (see useSplashHold).
 */
export const LaunchSplash = ({
  caption,
  shown,
  onShown,
  onHidden,
}: LaunchSplashProps) => (
  <AstraSplash
    source={splashSource()}
    caption={caption}
    shown={shown}
    onShown={onShown}
    onHidden={onHidden}
    style={StyleSheet.absoluteFill}
    testID="launch-splash"
  />
);
