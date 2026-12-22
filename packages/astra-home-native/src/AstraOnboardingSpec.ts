// @ts-ignore: the helper ships without a typed module path
import register from '@amazon-devices/react-native-kepler/Libraries/Utilities/registerGeneratedViewConfig';
import type {HostComponent, ViewProps} from 'react-native';

export interface AstraOnboardingNativeProps extends ViewProps {
  /** Tab-separated page records; see src/screens/Onboarding/encode.ts. */
  model: string;
  /** Same `key=#RRGGBBAA;...` format as AstraSettings. */
  palette: string;
  /** The page id; a change runs the page transition. */
  page: string;
  /** Index over the page's choice, field and button records, in order. */
  focus: number;
  /** -1 back, 1 forward, 0 none: which way the next page slides in. */
  direction: number;
}

const NAME = 'AstraOnboarding';

register(NAME, {
  uiViewClassName: NAME,
  bubblingEventTypes: {},
  directEventTypes: {},
  validAttributes: {
    model: true,
    palette: true,
    page: true,
    focus: true,
    direction: true,
  },
});

export default NAME as unknown as HostComponent<AstraOnboardingNativeProps>;
