// @ts-ignore: the helper ships without a typed module path
import register from '@amazon-devices/react-native-kepler/Libraries/Utilities/registerGeneratedViewConfig';
import type {HostComponent, ViewProps} from 'react-native';

/**
 * Props the native player chrome reads. Every text prop is a string, with ''
 * for none, so C++ never has to tell undefined from empty.
 */
export interface AstraPlayerChromeNativeProps extends ViewProps {
  title: string;
  subtitle: string;
  statusText: string;
  showTop: boolean;
  showBottom: boolean;
  /** '' for no hold, else 'startOver', 'next' or 'upNext'. */
  holdKind: string;
  /** How long the hold ring takes to fill, in ms. */
  holdFillMs: number;
  holdLabel: string;
  /** A short notice, '' for none. */
  notice: string;
  /** `key=#RRGGBBAA;...`, from encodePalette. */
  palette: string;
}

const NAME = 'AstraPlayerChrome';

register(NAME, {
  uiViewClassName: NAME,
  bubblingEventTypes: {},
  directEventTypes: {},
  validAttributes: {
    title: true,
    subtitle: true,
    statusText: true,
    showTop: true,
    showBottom: true,
    holdKind: true,
    holdFillMs: true,
    holdLabel: true,
    notice: true,
    palette: true,
  },
});

export default NAME as unknown as HostComponent<AstraPlayerChromeNativeProps>;
