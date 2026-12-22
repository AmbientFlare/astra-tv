// Registers the native <AstraKeyPace> box. Its one prop is the pace; style
// is a base view prop.
// @ts-ignore: the helper ships without a typed module path
import register from '@amazon-devices/react-native-kepler/Libraries/Utilities/registerGeneratedViewConfig';
import type {HostComponent, ViewProps} from 'react-native';

export interface AstraKeyPaceProps extends ViewProps {
  /**
   * The least time between two moves up or down while focus is inside, in
   * ms. A held key's repeats that come sooner are dropped before any view
   * inside sees them. 0 (the default) lets every key through.
   */
  verticalPaceMs?: number;
}

const NAME = 'AstraKeyPace';

register(NAME, {
  uiViewClassName: NAME,
  bubblingEventTypes: {},
  directEventTypes: {},
  validAttributes: {
    verticalPaceMs: true,
  },
});

export default NAME as unknown as HostComponent<AstraKeyPaceProps>;
