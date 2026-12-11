// Registers the native <AstraPressTarget> view. Its one prop of its own is
// the vertical pace; style and the focus props are base view props.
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
  verticalPaceMs?: number;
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
    verticalPaceMs: true,
  },
});

export default NAME as unknown as HostComponent<AstraPressTargetNativeProps>;
