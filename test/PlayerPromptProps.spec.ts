import {colors} from '../src/theme/colors';
import {playerPalette} from '../src/screens/PlayerScreen/overlay/palette';
import {initialOverlay} from '../src/screens/PlayerScreen/overlay/contract';
import {
  encodePrompt,
  promptViewProps,
} from '../src/screens/PlayerScreen/overlay/promptProps';
import {promptModel} from '../src/screens/PlayerScreen/overlay/models';
import type {PromptModel} from '../src/screens/PlayerScreen/overlay/models';
import {
  pausedEpisode,
  upNextCountdown,
} from '../src/screens/PlayerScreen/overlay/fixtures/fakeUiState';
import type {PlayerUiState} from '../src/screens/PlayerScreen/overlay/contract';

const US = '\u001f';
const RS = '\u001e';

const withPrompt = (prompt: PlayerUiState['prompt']) =>
  promptModel({...pausedEpisode, prompt});

const sample = (patch: Partial<PromptModel> = {}): PromptModel => ({
  kind: 'connectionLost',
  title: 'Title',
  body: [],
  buttons: [],
  defaultIndex: 0,
  ...patch,
});

describe('encodePrompt', () => {
  it('is empty for no prompt', () => {
    expect(encodePrompt(null)).toBe('');
  });

  it('writes kind, title and subtitle, then body, then button labels', () => {
    const model = sample({
      kind: 'upNext',
      title: 'Up next',
      subtitle: 'Sample Show S1 E2',
      body: ['Playing in 8 seconds'],
      buttons: [
        {label: 'Play now', command: {type: 'playNext'}},
        {label: 'Cancel', command: {type: 'declineUpNext'}},
      ],
    });
    expect(encodePrompt(model)).toBe(
      `upNext${US}Up next${US}Sample Show S1 E2${RS}Playing in 8 seconds${RS}Play now${US}Cancel`,
    );
  });

  it('leaves empty sections empty, so a notice has no buttons', () => {
    expect(encodePrompt(sample({kind: 'handoff', title: 'Starting'}))).toBe(
      `handoff${US}Starting${US}${RS}${RS}`,
    );
  });

  it('drops empty paragraphs but keeps every button', () => {
    const text = encodePrompt(
      sample({
        body: ['', 'One', ''],
        buttons: [{label: '', command: {type: 'stop'}}],
      }),
    );
    expect(text).toBe(`connectionLost${US}Title${US}${RS}One${RS}`);
  });

  it('escapes the separators and the escape character', () => {
    const text = encodePrompt(
      sample({
        title: `a${US}b${RS}c\\d`,
        body: [`x${US}y`],
        buttons: [{label: `${RS}z`, command: {type: 'stop'}}],
      }),
    );
    // Exactly two RS and no stray US inside fields.
    expect(text.split(RS)).toHaveLength(3);
    expect(text.split(RS)[0]).toBe(`connectionLost${US}a\\ub\\rc\\\\d${US}`);
    expect(text.split(RS)[1]).toBe('x\\uy');
    expect(text.split(RS)[2]).toBe('\\rz');
  });

  it('keeps real copy intact, including the stop prompt order', () => {
    const exit = withPrompt({kind: 'exitConfirm'})!;
    const [, , buttons] = encodePrompt(exit).split(RS);
    expect(buttons.split(US)).toEqual(exit.buttons.map((b) => b.label));
    expect(encodePrompt(exit)).toContain('Stop Playback');
  });
});

describe('promptViewProps', () => {
  const palette = playerPalette(colors);

  it('is all empty for no prompt', () => {
    expect(promptViewProps(null, initialOverlay(), palette)).toMatchObject({
      model: '',
      focusIndex: -1,
      progressMs: 0,
    });
  });

  it('encodes the palette, ring width included, or passes a string through', () => {
    const props = promptViewProps(null, initialOverlay(), palette);
    expect(props.palette).toContain('focusRingWidth=1.5');
    expect(props.palette).toContain('focusFill=');
    expect(
      promptViewProps(null, initialOverlay(), 'accent=#4CC9F0FF').palette,
    ).toBe('accent=#4CC9F0FF');
  });

  it('focuses the button the overlay points at, clamped to the buttons', () => {
    const exit = withPrompt({kind: 'exitConfirm'});
    const at = (promptIndex: number) =>
      promptViewProps(exit, {...initialOverlay(), promptIndex}, palette)
        .focusIndex;
    expect(at(0)).toBe(0);
    expect(at(1)).toBe(1);
    expect(at(5)).toBe(1);
    expect(at(-3)).toBe(0);
    expect(at(Number.NaN)).toBe(0);
  });

  it('has no focus on a prompt without buttons', () => {
    const sleeping = withPrompt({kind: 'sleeping'});
    expect(
      promptViewProps(sleeping, {...initialOverlay(), promptIndex: 1}, palette)
        .focusIndex,
    ).toBe(-1);
  });

  it('drains the Up next line over the seconds left, and only then', () => {
    const countdown = promptModel(upNextCountdown);
    expect(
      promptViewProps(countdown, initialOverlay(), palette).progressMs,
    ).toBe(8000);
    const confirm = withPrompt({kind: 'upNext', secondsLeft: null});
    expect(promptViewProps(confirm, initialOverlay(), palette).progressMs).toBe(
      0,
    );
    const credits = withPrompt({kind: 'credits'});
    expect(promptViewProps(credits, initialOverlay(), palette).progressMs).toBe(
      0,
    );
  });

  it('never sends a negative or fractional time', () => {
    const at = (secondsLeft: number) =>
      promptViewProps(
        sample({progress: {secondsLeft}}),
        initialOverlay(),
        palette,
      ).progressMs;
    expect(at(-2)).toBe(0);
    expect(at(1.2345)).toBe(1235);
    expect(at(Number.NaN)).toBe(0);
  });
});
