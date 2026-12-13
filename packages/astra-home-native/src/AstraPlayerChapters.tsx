import React from 'react';
import type {StyleProp, ViewStyle} from 'react-native';
import AstraPlayerChaptersNative from './AstraPlayerChaptersSpec';

/** The row's frame height in dp; the native layout is built on it. */
export const CHAPTERS_HEIGHT = 104;

export interface PlayerChapterCard {
  name: string;
  /** The start time as shown, such as "12:30". */
  startLabel: string;
}

export interface AstraPlayerChaptersProps {
  chapters: readonly PlayerChapterCard[];
  /** Index into `chapters`; -1 or omitted draws no focus. */
  focusIndex?: number;
  /**
   * Where each card's picture comes from, one record per chapter (see
   * encodeChapterPictures). Native loads only the cards on screen.
   */
  pictures?: string | null;
  /** True to drop the decoded pictures, for example while the row is hidden. */
  releaseImages?: boolean;
  /** From encodePalette. */
  palette: string;
  style?: StyleProp<ViewStyle>;
}

/** 'start;name' items joined with '|'. '|' can't appear in a name. */
export const encodeChapters = (
  chapters: readonly PlayerChapterCard[],
): string =>
  chapters
    .map(
      ({name, startLabel}) =>
        `${startLabel.replace(/[|;]/g, '')};${name.replace(/\|/g, '/')}`,
    )
    .join('|');

/**
 * The player's chapters row, drawn natively: a card per chapter with its name
 * and start time, and a picture on each card on screen. Display only; the
 * overlay's dispatcher owns focus and passes `focusIndex`.
 */
const AstraPlayerChaptersBase = ({
  chapters,
  focusIndex = -1,
  pictures,
  releaseImages = false,
  palette,
  style,
}: AstraPlayerChaptersProps) => (
  <AstraPlayerChaptersNative
    chapters={encodeChapters(chapters)}
    focusIndex={focusIndex}
    pictures={pictures ?? ''}
    releaseImages={releaseImages}
    palette={palette}
    focusable={false}
    pointerEvents="none"
    style={[style, {height: CHAPTERS_HEIGHT}]}
  />
);

export const AstraPlayerChapters = React.memo(AstraPlayerChaptersBase);
