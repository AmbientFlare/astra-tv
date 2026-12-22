// @ts-ignore: the helper ships without a typed module path
import register from '@amazon-devices/react-native-kepler/Libraries/Utilities/registerGeneratedViewConfig';
import type {
  HostComponent,
  NativeSyntheticEvent,
  ViewProps,
} from 'react-native';

/** Props the native rail reads. Text props use '' for a missing value. */
export interface AstraRailNativeProps extends ViewProps {
  /**
   * One line per item, top to bottom: id, label, icon, group and parent,
   * separated by tabs. A child has no icon and names its parent; it follows
   * the parent in the list.
   */
  items: string;
  activeId: string;
  accent: string;
  profileName: string;
  profileAvatarUrl: string;
  expandedWidth: number;
  /** Drawn at the panel's foot while it is open; '' for none. */
  clockText: string;
  foldOpen: boolean;
  onSelect?: (event: NativeSyntheticEvent<{id: string}>) => void;
  onExit?: (event: NativeSyntheticEvent<{reason: string}>) => void;
  onExpandedChange?: (event: NativeSyntheticEvent<{expanded: boolean}>) => void;
  onFoldChange?: (event: NativeSyntheticEvent<{open: boolean}>) => void;
}

const NAME = 'AstraRail';

register(NAME, {
  uiViewClassName: NAME,
  bubblingEventTypes: {},
  directEventTypes: {
    topSelect: {registrationName: 'onSelect'},
    topExit: {registrationName: 'onExit'},
    topExpandedChange: {registrationName: 'onExpandedChange'},
    topFoldChange: {registrationName: 'onFoldChange'},
  },
  validAttributes: {
    items: true,
    activeId: true,
    accent: true,
    profileName: true,
    profileAvatarUrl: true,
    expandedWidth: true,
    clockText: true,
    foldOpen: true,
  },
});

export default NAME as unknown as HostComponent<AstraRailNativeProps>;
