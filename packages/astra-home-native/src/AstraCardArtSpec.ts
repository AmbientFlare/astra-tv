// Registers the native <AstraCardArt> view. A prop reaches C++ only if it is
// listed in validAttributes here and in registerProps() in
// kepler/card/AstraCardArtViewManager.cpp.
// @ts-ignore: the helper ships without a typed module path
import register from '@amazon-devices/react-native-kepler/Libraries/Utilities/registerGeneratedViewConfig';
import type {
  HostComponent,
  NativeSyntheticEvent,
  ViewProps,
} from 'react-native';

export interface AstraCardMetrics {
  loadAttempts: number;
  loadSuccesses: number;
  loadFailures: number;
  staleCallbacks: number;
  cancelAttempts: number;
  activeCards: number;
  parkedCards: number;
  focusChanges: number;
  mounts: number;
  unmounts: number;
  fillFailures: number;
  unsupportedFormat: number;
  invalidInput: number;
  decodeErrors: number;
  internalErrors: number;
  evictions: number;
}

export interface AstraCardArtNativeProps extends ViewProps {
  imageUrl?: string;
  /** The width JS laid the view out at, so C++ can convert dp to pixels. */
  dpWidth: number;
  focused: boolean;
  accent: string;
  /** 0..1; left out when there is no bar. */
  progress?: number;
  cornerPill?: string;
  countPill?: string;
  blurred?: boolean;
  placeholderColor?: string;
  /** 'posterOnBlur' shows the whole image over a blurred copy of fillUrl. */
  fit?: 'cover' | 'posterOnBlur';
  fillUrl?: string;
  /** Darkens the art, for the sliver beside the selection. */
  dim?: boolean;
  diagnosticsEnabled?: boolean;
  onCardMetrics?: (event: NativeSyntheticEvent<AstraCardMetrics>) => void;
}

const NAME = 'AstraCardArt';

register(NAME, {
  uiViewClassName: NAME,
  bubblingEventTypes: {},
  directEventTypes: {topCardMetrics: {registrationName: 'onCardMetrics'}},
  validAttributes: {
    imageUrl: true,
    dpWidth: true,
    focused: true,
    accent: true,
    progress: true,
    cornerPill: true,
    countPill: true,
    blurred: true,
    placeholderColor: true,
    fit: true,
    fillUrl: true,
    dim: true,
    diagnosticsEnabled: true,
  },
});

export default NAME as unknown as HostComponent<AstraCardArtNativeProps>;
