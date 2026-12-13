// @ts-ignore: the helper ships without a typed module path
import register from '@amazon-devices/react-native-kepler/Libraries/Utilities/registerGeneratedViewConfig';
import type {HostComponent, ViewProps} from 'react-native';

/**
 * Props the native Menu pop-up reads. The model is one string (its format is
 * documented in kepler/player/AstraPlayerOptionsViewManager.h and built by
 * optionsViewProps in the app).
 */
export interface AstraPlayerOptionsNativeProps extends ViewProps {
  model: string;
  /** The focused column, or -1 for none. */
  focusColumn: number;
  /** The focused row in that column, or -1 for none. */
  focusRow: number;
  /** `key=#RRGGBBAA;...`, from encodePalette. */
  palette: string;
}

const NAME = 'AstraPlayerOptions';

register(NAME, {
  uiViewClassName: NAME,
  bubblingEventTypes: {},
  directEventTypes: {},
  validAttributes: {
    model: true,
    focusColumn: true,
    focusRow: true,
    palette: true,
  },
});

export default NAME as unknown as HostComponent<AstraPlayerOptionsNativeProps>;
