import React from 'react';
import {render} from '@testing-library/react-native';
import {AstraPlayerOptions} from '@astra/home-native';

const nativeProps = (ui: React.ReactElement) =>
  render(ui).getByTestId('native-host').props;

describe('<AstraPlayerOptions>', () => {
  it('passes the model, the focus and the palette through', () => {
    const props = nativeProps(
      <AstraPlayerOptions
        model={'AO1\nT|Playback Options'}
        focusColumn={1}
        focusRow={2}
        palette="accent=#4CC9F0FF"
      />,
    );
    expect(props).toMatchObject({
      model: 'AO1\nT|Playback Options',
      focusColumn: 1,
      focusRow: 2,
      palette: 'accent=#4CC9F0FF',
    });
  });

  it('never takes focus or touches', () => {
    const props = nativeProps(
      <AstraPlayerOptions model="" focusColumn={-1} focusRow={-1} palette="" />,
    );
    expect(props).toMatchObject({
      focusable: false,
      pointerEvents: 'none',
      focusColumn: -1,
      focusRow: -1,
    });
  });

  it('sends no undefined props', () => {
    const props = nativeProps(
      <AstraPlayerOptions model="" focusColumn={-1} focusRow={-1} palette="" />,
    );
    const missing = Object.entries(props).filter(
      ([k, v]) => k !== 'children' && v === undefined,
    );
    // style is the caller's, and may be absent.
    expect(missing.map(([k]) => k).filter((k) => k !== 'style')).toEqual([]);
  });
});
