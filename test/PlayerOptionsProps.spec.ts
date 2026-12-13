import {
  initialOverlay,
  type OverlayState,
} from '../src/screens/PlayerScreen/overlay/contract';
import {optionsModel} from '../src/screens/PlayerScreen/overlay/models';
import type {OptionsModel} from '../src/screens/PlayerScreen/overlay/models';
import {
  encodeOptionsModel,
  optionsViewProps,
} from '../src/screens/PlayerScreen/overlay/optionsProps';
import {playerPalette} from '../src/screens/PlayerScreen/overlay/palette';
import {pausedEpisode} from '../src/screens/PlayerScreen/overlay/fixtures/fakeUiState';
import {colors} from '../src/theme/colors';

const palette = playerPalette(colors);
const open = (patch: Partial<OverlayState> = {}): OverlayState => ({
  ...initialOverlay(),
  layer: 'options',
  ...patch,
});

/** The inverse of the encoding, as the C++ side reads it. */
const decode = (text: string) =>
  text.split('\n').map((line) => {
    const fields: string[] = [];
    let cur = '';
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '\\' && i + 1 < line.length) {
        const n = line[++i];
        cur += n === 'n' ? '\n' : n;
      } else if (c === '|') {
        fields.push(cur);
        cur = '';
      } else {
        cur += c;
      }
    }
    fields.push(cur);
    return fields;
  });

describe('encodeOptionsModel', () => {
  const model = optionsModel(pausedEpisode);

  it('starts with the version, title and stream line, then each column', () => {
    const records = decode(encodeOptionsModel(model));
    expect(records[0]).toEqual(['AO1']);
    expect(records[1]).toEqual(['T', model.title]);
    expect(records[2]).toEqual(['S', model.streamInfoLine]);
    expect(records.filter((r) => r[0] === 'C').map((r) => r[1])).toEqual(
      model.columns.map((c) => c.heading),
    );
  });

  it('writes the column slots right after the stream line', () => {
    const lines = encodeOptionsModel(model).split('\n');
    expect(lines[3]).toBe('W|4');
    expect(
      encodeOptionsModel(optionsModel(pausedEpisode, 'tracks')).split('\n')[3],
    ).toBe('W|4');
  });

  it('round-trips every row, selection, badge and hint', () => {
    const records = decode(encodeOptionsModel(model));
    const rows = records.filter((r) => r[0] === 'R');
    expect(rows).toHaveLength(
      model.columns.reduce((n, c) => n + c.rows.length, 0),
    );
    const flat = model.columns.flatMap((c) => c.rows);
    flat.forEach((row, i) => {
      expect(rows[i][1]).toBe(row.selected ? '1' : '0');
      expect(rows[i][2]).toBe(row.label);
      expect(rows[i][3]).toBe(
        row.badge ? (row.badge.tone === 'instant' ? 'i' : 'r') : '',
      );
      expect(rows[i][4]).toBe(row.badge?.label ?? '');
    });
    const hints = records.filter((r) => r[0] === 'C').map((r) => r[3]);
    expect(hints).toEqual(model.columns.map((c) => c.hint ?? ''));
  });

  it('sends the empty text of a column with no rows', () => {
    const empty: OptionsModel = {
      title: 'Playback Options',
      streamInfoLine: '',
      columnSlots: 4,
      columns: [
        {id: 'audio', heading: 'Audio', rows: [], emptyText: 'Default audio'},
      ],
    };
    expect(decode(encodeOptionsModel(empty))[4]).toEqual([
      'C',
      'Audio',
      'Default audio',
      '',
    ]);
  });

  it('escapes the separator characters in labels', () => {
    const tricky: OptionsModel = {
      title: 'A|B',
      streamInfoLine: 'x\\y',
      columnSlots: 4,
      columns: [
        {
          id: 'audio',
          heading: 'Sample | Heading',
          hint: 'line one\nline two',
          rows: [
            {
              label: 'Sample Show | Part \\ 2\r\nsecond',
              selected: true,
              badge: {label: 'a|b', tone: 'reload'},
              command: {type: 'toggleStats'},
              closes: false,
            },
          ],
        },
      ],
    };
    const text = encodeOptionsModel(tricky);
    // One record per line: no raw newline survives inside a field.
    expect(text.split('\n')).toHaveLength(6);
    const records = decode(text);
    expect(records[1]).toEqual(['T', 'A|B']);
    expect(records[2]).toEqual(['S', 'x\\y']);
    expect(records[3]).toEqual(['W', '4']);
    expect(records[4]).toEqual([
      'C',
      'Sample | Heading',
      '',
      'line one\nline two',
    ]);
    expect(records[5]).toEqual([
      'R',
      '1',
      'Sample Show | Part \\ 2\nsecond',
      'r',
      'a|b',
    ]);
  });
});

describe('optionsViewProps', () => {
  const model = optionsModel(pausedEpisode);

  it('maps the overlay focus to column and row', () => {
    const props = optionsViewProps(
      model,
      open({optionsColumn: 1, optionsRow: 2}),
      palette,
    );
    expect(props.focusColumn).toBe(1);
    expect(props.focusRow).toBe(2);
    expect(props.model).toBe(encodeOptionsModel(model));
  });

  it('clamps focus to the columns and rows that exist', () => {
    const props = optionsViewProps(
      model,
      open({optionsColumn: 9, optionsRow: 99}),
      palette,
    );
    expect(props.focusColumn).toBe(model.columns.length - 1);
    expect(props.focusRow).toBe(
      model.columns[model.columns.length - 1].rows.length - 1,
    );
    expect(
      optionsViewProps(
        model,
        open({optionsColumn: -3, optionsRow: -1}),
        palette,
      ),
    ).toMatchObject({focusColumn: 0, focusRow: 0});
  });

  it('has no focused row outside the pop-up or in a column with no rows', () => {
    expect(
      optionsViewProps(model, {...open(), layer: 'controls'}, palette).focusRow,
    ).toBe(-1);
    const empty: OptionsModel = {
      ...model,
      columns: [{id: 'audio', heading: 'Audio', rows: [], emptyText: 'x'}],
    };
    expect(optionsViewProps(empty, open(), palette)).toMatchObject({
      focusColumn: 0,
      focusRow: -1,
    });
    expect(
      optionsViewProps({...model, columns: []}, open(), palette),
    ).toMatchObject({focusColumn: -1, focusRow: -1});
  });

  it('carries the palette, with the ring width as a plain number', () => {
    const {palette: encoded} = optionsViewProps(model, open(), palette);
    expect(encoded).toContain('focusRing=#');
    expect(encoded).toMatch(/focusRingWidth=1\.5(;|$)/);
    expect(encoded).toContain('panelBackground=#');
  });
});
