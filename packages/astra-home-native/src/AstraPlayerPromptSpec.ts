// @ts-ignore: the helper ships without a typed module path
import register from '@amazon-devices/react-native-kepler/Libraries/Utilities/registerGeneratedViewConfig';
import type {HostComponent, ViewProps} from 'react-native';

/**
 * Props the native player prompt reads. Every prop always has a value, so C++
 * never has to tell undefined from empty.
 */
export interface AstraPlayerPromptNativeProps extends ViewProps {
  /** The prompt, encoded by promptViewProps; '' for none. */
  model: string;
  /** The focused button, or -1 for none. */
  focusIndex: number;
  /** The Up next line drains from full to empty over this long; 0 for no line. */
  progressMs: number;
  /** `key=#RRGGBBAA;...`, from encodePalette. */
  palette: string;
}

const NAME = 'AstraPlayerPrompt';

register(NAME, {
  uiViewClassName: NAME,
  bubblingEventTypes: {},
  directEventTypes: {},
  validAttributes: {
    model: true,
    focusIndex: true,
    progressMs: true,
    palette: true,
  },
});

export default NAME as unknown as HostComponent<AstraPlayerPromptNativeProps>;
