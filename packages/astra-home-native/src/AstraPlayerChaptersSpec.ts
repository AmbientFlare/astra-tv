// @ts-ignore: the helper ships without a typed module path
import register from '@amazon-devices/react-native-kepler/Libraries/Utilities/registerGeneratedViewConfig';
import type {HostComponent, ViewProps} from 'react-native';

/** Props the native chapters row reads. */
export interface AstraPlayerChaptersNativeProps extends ViewProps {
  /** `start;name` items joined with '|', in order. */
  chapters: string;
  /** Index of the focused card, or -1 for none. */
  focusIndex: number;
  /** Each card's picture source, from encodeChapterPictures; '' for none. */
  pictures: string;
  /** True to drop the decoded pictures from memory. */
  releaseImages: boolean;
  /** `key=#RRGGBBAA;...`, from encodePalette. */
  palette: string;
}

const NAME = 'AstraPlayerChapters';

register(NAME, {
  uiViewClassName: NAME,
  bubblingEventTypes: {},
  directEventTypes: {},
  validAttributes: {
    chapters: true,
    focusIndex: true,
    pictures: true,
    releaseImages: true,
    palette: true,
  },
});

export default NAME as unknown as HostComponent<AstraPlayerChaptersNativeProps>;
