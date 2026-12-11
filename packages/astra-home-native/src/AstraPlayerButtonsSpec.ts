// @ts-ignore: the helper ships without a typed module path
import register from '@amazon-devices/react-native-kepler/Libraries/Utilities/registerGeneratedViewConfig';
import type {HostComponent, ViewProps} from 'react-native';

/** Props the native button row reads. */
export interface AstraPlayerButtonsNativeProps extends ViewProps {
  /** `id:label` items joined with '|', in the order they are drawn. */
  buttons: string;
  /** Index into the items of the focused button, or -1 for none. */
  focusIndex: number;
  paused: boolean;
  /** The step number drawn in the two skip icons; 0 for none. */
  seekStepSec: number;
  /** `key=#RRGGBBAA;...`, from encodePalette. */
  palette: string;
}

const NAME = 'AstraPlayerButtons';

register(NAME, {
  uiViewClassName: NAME,
  bubblingEventTypes: {},
  directEventTypes: {},
  validAttributes: {
    buttons: true,
    focusIndex: true,
    paused: true,
    seekStepSec: true,
    palette: true,
  },
});

export default NAME as unknown as HostComponent<AstraPlayerButtonsNativeProps>;
