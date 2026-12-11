// @ts-ignore: the helper ships without a typed module path
import register from '@amazon-devices/react-native-kepler/Libraries/Utilities/registerGeneratedViewConfig';
import type {HostComponent, ViewProps} from 'react-native';

/**
 * Props the native seek bar reads. Times are in seconds; a preview of -1
 * means none. Text props are strings, with '' for none.
 */
export interface AstraSeekBarNativeProps extends ViewProps {
  positionSec: number;
  durationSec: number;
  /** The pending seek target, or -1. */
  previewSec: number;
  /** How far the buffer reaches, or -1. */
  bufferedSec: number;
  /** Chapter start times in seconds, joined with '|'. */
  chapterTicks: string;
  /** 'full' with labels, or 'peek' for the slim strip. */
  variant: string;
  focused: boolean;
  /** The target time over the marker, and the step beside it. */
  targetLabel: string;
  stepLabel: string;
  /** The trickplay sheet, and the tile in it; '' for no thumbnail. */
  thumbUrl: string;
  thumbX: number;
  thumbY: number;
  thumbW: number;
  thumbH: number;
  thumbSheetW: number;
  thumbSheetH: number;
  /** True to drop the decoded sheets from memory. */
  releaseImages: boolean;
  /** `key=#RRGGBBAA;...`, from encodePalette. */
  palette: string;
}

const NAME = 'AstraSeekBar';

register(NAME, {
  uiViewClassName: NAME,
  bubblingEventTypes: {},
  directEventTypes: {},
  validAttributes: {
    positionSec: true,
    durationSec: true,
    previewSec: true,
    bufferedSec: true,
    chapterTicks: true,
    variant: true,
    focused: true,
    targetLabel: true,
    stepLabel: true,
    thumbUrl: true,
    thumbX: true,
    thumbY: true,
    thumbW: true,
    thumbH: true,
    thumbSheetW: true,
    thumbSheetH: true,
    releaseImages: true,
    palette: true,
  },
});

export default NAME as unknown as HostComponent<AstraSeekBarNativeProps>;
