// Registers the native <AstraPressTarget> view. It reads no props of its own;
// style and the focus props are base view props.
// @ts-ignore: the helper ships without a typed module path
import register from '@amazon-devices/react-native-kepler/Libraries/Utilities/registerGeneratedViewConfig';
import type {
  HostComponent,
  NativeSyntheticEvent,
  ViewProps,
} from 'react-native';

export interface AstraPressTargetNativeProps extends ViewProps {
  onPress?: (event: NativeSyntheticEvent<Record<string, never>>) => void;
  onLongPress?: (
    event: NativeSyntheticEvent<{reason: 'hold' | 'menu'}>,
  ) => void;
  onFocusChange?: (event: NativeSyntheticEvent<{focused: boolean}>) => void;
}

const NAME = 'AstraPressTarget';

register(NAME, {
  uiViewClassName: NAME,
  bubblingEventTypes: {},
  directEventTypes: {
    topPress: {registrationName: 'onPress'},
    topLongPress: {registrationName: 'onLongPress'},
    topFocusChange: {registrationName: 'onFocusChange'},
  },
  validAttributes: {
    focusable: true,
  },
});

export default NAME as unknown as HostComponent<AstraPressTargetNativeProps>;
