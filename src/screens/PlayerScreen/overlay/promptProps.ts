import type {OverlayState} from './contract';
import type {PromptModel} from './models';
import {encodePalette} from './paletteCodec';
import type {PlayerPalette} from './palette';

/**
 * What the native AstraPlayerPrompt takes in. `model` is `promptModel(s)`
 * flattened to one string, '' for no prompt:
 *
 *   kind US title US subtitle RS body1 US body2 ... RS button1 US button2 ...
 *
 * US is U+001F and RS is U+001E. Inside a field a backslash is `\\`, US is
 * `\u` and RS is `\r`, so no field ever holds a separator and C++ splits
 * first and unescapes after. An empty section has no entries. Commands and
 * `defaultIndex` stay in TS; C++ only draws labels. Keep in step with
 * parsePrompt in kepler/player/AstraPlayerPromptViewManager.cpp.
 */
export interface PromptViewProps {
  model: string;
  focusIndex: number;
  progressMs: number;
  palette: string;
}

const US = '\u001f';
const RS = '\u001e';

const escapeField = (text: string): string =>
  text.replace(/\\/g, '\\\\').split(US).join('\\u').split(RS).join('\\r');

export const encodePrompt = (model: PromptModel | null): string => {
  if (model === null) {
    return '';
  }
  const head = [model.kind, model.title, model.subtitle ?? '']
    .map(escapeField)
    .join(US);
  // An empty paragraph draws nothing and would only add a gap.
  const body = model.body
    .filter((paragraph) => paragraph.length > 0)
    .map(escapeField)
    .join(US);
  const buttons = model.buttons.map((b) => escapeField(b.label)).join(US);
  return [head, body, buttons].join(RS);
};

/** The native props for the prompt on screen (null = none). */
export const promptViewProps = (
  model: PromptModel | null,
  overlay: Pick<OverlayState, 'promptIndex'>,
  palette: PlayerPalette | string,
): PromptViewProps => {
  const count = model?.buttons.length ?? 0;
  const seconds = model?.progress?.secondsLeft ?? 0;
  return {
    model: encodePrompt(model),
    focusIndex:
      count === 0
        ? -1
        : Math.max(
            0,
            Math.min(count - 1, Math.trunc(overlay.promptIndex) || 0),
          ),
    progressMs: Number.isFinite(seconds)
      ? Math.max(0, Math.round(seconds * 1000))
      : 0,
    palette:
      typeof palette === 'string'
        ? palette
        : encodePalette(
            // focusRingWidth is a number; the codec takes strings.
            Object.fromEntries(
              Object.entries(palette).map(([key, value]) => [
                key,
                String(value),
              ]),
            ),
          ),
  };
};
