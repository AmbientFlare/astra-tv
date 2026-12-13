// @ts-ignore: the helper ships without a typed module path
import register from '@amazon-devices/react-native-kepler/Libraries/Utilities/registerGeneratedViewConfig';
import type {
  HostComponent,
  NativeSyntheticEvent,
  ViewProps,
} from 'react-native';

export interface AstraSplashNativeProps extends ViewProps {
  /** Resolved URI of the bundled splash_1080.jpg. */
  source: string;
  /** Localized line under the motto; '' shows none. */
  caption: string;
  /** false fades the view out (400 ms), then frees the picture. */
  shown: boolean;
  /** The picture is on screen, so the system splash under it can go. */
  onShown?: (event: NativeSyntheticEvent<{}>) => void;
  /** The fade-out finished and the picture was released. */
  onHidden?: (event: NativeSyntheticEvent<{}>) => void;
}

const NAME = 'AstraSplash';

register(NAME, {
  uiViewClassName: NAME,
  bubblingEventTypes: {},
  directEventTypes: {
    topShown: {registrationName: 'onShown'},
    topHidden: {registrationName: 'onHidden'},
  },
  validAttributes: {source: true, caption: true, shown: true},
});

export default NAME as unknown as HostComponent<AstraSplashNativeProps>;
