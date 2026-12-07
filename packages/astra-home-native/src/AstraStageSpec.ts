// @ts-ignore: the helper ships without a typed module path
import register from '@amazon-devices/react-native-kepler/Libraries/Utilities/registerGeneratedViewConfig';
import type {
  HostComponent,
  NativeSyntheticEvent,
  ViewProps,
} from 'react-native';

/**
 * Props the native stage reads. Every text prop is a string, with '' for a
 * missing value, so C++ never has to tell undefined from empty.
 */
export interface AstraStageNativeProps extends ViewProps {
  hasItem: boolean;
  title: string;
  logoUrl: string;
  subtitle: string;
  /** Year, rating, runtime and community rating, joined with ' · '. */
  metaLine: string;
  /** The strip variant's one line: title, year and runtime. */
  stripLine: string;
  /** Technical badges joined with '|', for example '4K|Atmos'. */
  badges: string;
  synopsis: string;
  backdropUrl: string;
  /** Backdrops to warm the cache with, joined with '|'. */
  prefetchUrls: string;
  variant: string;
  /** 'cover', 'posterOnBlur', or '' outside the hero. */
  artKind: string;
  fillUrl: string;
  /** The hero's genres · year · length · rating · score line. */
  factsLine: string;
  pageCount: number;
  pageIndex: number;
  /** Hero only: extra left room for the text, in dp. */
  textInset?: number;
  accent: string;
  clockText: string;
  noticeId?: string;
  noticeTitle?: string;
  noticeBody?: string;
  noticeImageUrl?: string;
  onFullyDrawn?: (event: NativeSyntheticEvent<{}>) => void;
}

const NAME = 'AstraStage';

register(NAME, {
  uiViewClassName: NAME,
  bubblingEventTypes: {},
  directEventTypes: {
    topFullyDrawn: {registrationName: 'onFullyDrawn'},
  },
  validAttributes: {
    hasItem: true,
    title: true,
    logoUrl: true,
    subtitle: true,
    metaLine: true,
    stripLine: true,
    badges: true,
    synopsis: true,
    backdropUrl: true,
    prefetchUrls: true,
    variant: true,
    artKind: true,
    fillUrl: true,
    factsLine: true,
    pageCount: true,
    pageIndex: true,
    textInset: true,
    accent: true,
    clockText: true,
    noticeId: true,
    noticeTitle: true,
    noticeBody: true,
    noticeImageUrl: true,
  },
});

export default NAME as unknown as HostComponent<AstraStageNativeProps>;
