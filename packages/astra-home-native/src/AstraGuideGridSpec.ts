// @ts-ignore: the helper ships without a typed module path
import register from '@amazon-devices/react-native-kepler/Libraries/Utilities/registerGeneratedViewConfig';
import type {
  HostComponent,
  NativeSyntheticEvent,
  ViewProps,
} from 'react-native';

export interface AstraGuideGridNativeProps extends ViewProps {
  channelsData: string;
  cellsData: string;
  timeLabelsData: string;
  accent: string;
  initialChannelId: string;
  windowStart: number;
  windowEnd: number;
  now: number;
  dpWidth: number;
  onFocusProgram?: (
    event: NativeSyntheticEvent<{
      cellId: string;
      channelIndex: number;
      time: number;
    }>,
  ) => void;
  onSelectProgram?: (
    event: NativeSyntheticEvent<{
      cellId: string;
      channelIndex: number;
      time: number;
    }>,
  ) => void;
  onNeedRange?: (
    event: NativeSyntheticEvent<{
      channelStart: number;
      channelEnd: number;
      timeStart: number;
      timeEnd: number;
    }>,
  ) => void;
  onExit?: (event: NativeSyntheticEvent<{direction: 'up' | 'left'}>) => void;
}

const NAME = 'AstraGuideGrid';

register(NAME, {
  uiViewClassName: NAME,
  bubblingEventTypes: {},
  directEventTypes: {
    topFocusProgram: {registrationName: 'onFocusProgram'},
    topSelectProgram: {registrationName: 'onSelectProgram'},
    topNeedRange: {registrationName: 'onNeedRange'},
    topExit: {registrationName: 'onExit'},
  },
  validAttributes: {
    channelsData: true,
    cellsData: true,
    timeLabelsData: true,
    accent: true,
    initialChannelId: true,
    windowStart: true,
    windowEnd: true,
    now: true,
    dpWidth: true,
  },
});

export default NAME as unknown as HostComponent<AstraGuideGridNativeProps>;
