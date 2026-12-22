// @ts-ignore: the helper ships without a typed module path
import register from '@amazon-devices/react-native-kepler/Libraries/Utilities/registerGeneratedViewConfig';
import type {HostComponent, ViewProps} from 'react-native';
export interface AstraSettingsNativeProps extends ViewProps {
  model: string;
  palette: string;
  section: number;
  focusRow: number;
}
const NAME = 'AstraSettings';
register(NAME, {
  uiViewClassName: NAME,
  bubblingEventTypes: {},
  directEventTypes: {},
  validAttributes: {model: true, palette: true, section: true, focusRow: true},
});
export default NAME as unknown as HostComponent<AstraSettingsNativeProps>;
