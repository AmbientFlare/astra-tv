import type {OverlayState} from './contract';
import type {OptionsModel} from './models';
import {encodePalette} from './paletteCodec';
import type {PlayerPalette} from './palette';

/**
 * What <AstraPlayerOptions> takes. `model` is one string, so a change is one
 * prop and C++ parses it once. Format (also in
 * kepler/player/AstraPlayerOptionsViewManager.h):
 *
 *   AO1                                   header, always first
 *   T|<title>
 *   S|<stream info line>
 *   W|<slots>                             columns the panel is sized for
 *   C|<heading>|<empty text>|<hint>       starts a column; '' for none
 *   R|<selected 0/1>|<label>|<tone>|<badge label>   a row of that column
 *
 * Records are separated by a real newline. Fields are separated by '|'. In a
 * field, '\\' stands for a backslash, '\|' for a bar and '\n' for a line
 * break, so any label survives. Tone is 'i' (instant), 'r' (reload) or ''
 * for no badge. A record kind native does not know is skipped, so the format can
 * grow.
 */
export const OPTIONS_MODEL_VERSION = 'AO1';

export const escapeField = (text: string): string =>
  text
    .replace(/\\/g, '\\\\')
    .replace(/\|/g, '\\|')
    .replace(/\r\n|\r|\n/g, '\\n');

const toneCode = (tone: 'instant' | 'reload'): string =>
  tone === 'instant' ? 'i' : 'r';

export const encodeOptionsModel = (model: OptionsModel): string => {
  const lines = [
    OPTIONS_MODEL_VERSION,
    `T|${escapeField(model.title)}`,
    `S|${escapeField(model.streamInfoLine)}`,
    `W|${model.columnSlots}`,
  ];
  for (const column of model.columns) {
    lines.push(
      [
        'C',
        escapeField(column.heading),
        escapeField(column.emptyText ?? ''),
        escapeField(column.hint ?? ''),
      ].join('|'),
    );
    for (const row of column.rows) {
      lines.push(
        [
          'R',
          row.selected ? '1' : '0',
          escapeField(row.label),
          row.badge ? toneCode(row.badge.tone) : '',
          row.badge ? escapeField(row.badge.label) : '',
        ].join('|'),
      );
    }
  }
  return lines.join('\n');
};

export interface OptionsViewProps {
  model: string;
  /** The focused column, or -1 for none. */
  focusColumn: number;
  /** The focused row in that column, or -1 for none. */
  focusRow: number;
  palette: string;
}

const clampIndex = (value: number, last: number) =>
  Math.max(0, Math.min(last, Number.isFinite(value) ? Math.trunc(value) : 0));

/**
 * The native props for the Menu pop-up. Focus is clamped the way the key
 * dispatcher clamps it; a column with no rows, or any layer but the pop-up,
 * has no focused row.
 */
export const optionsViewProps = (
  model: OptionsModel,
  overlay: OverlayState,
  palette: PlayerPalette,
): OptionsViewProps => {
  const lastColumn = model.columns.length - 1;
  const focusColumn =
    lastColumn < 0 ? -1 : clampIndex(overlay.optionsColumn, lastColumn);
  const rows = focusColumn < 0 ? [] : model.columns[focusColumn].rows;
  const focusRow =
    overlay.layer !== 'options' || rows.length === 0
      ? -1
      : clampIndex(overlay.optionsRow, rows.length - 1);
  return {
    model: encodeOptionsModel(model),
    focusColumn,
    focusRow,
    palette: encodePalette({...palette}),
  };
};
