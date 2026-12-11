import React from 'react';
import {render} from '@testing-library/react-native';
import {AstraPlayerPrompt} from '@astra/home-native';

const nativeProps = (ui: React.ReactElement) =>
  render(ui).getByTestId('native-host').props;

describe('<AstraPlayerPrompt>', () => {
  it('sends no prompt, no focus and no line when given only a model', () => {
    const props = nativeProps(<AstraPlayerPrompt model="" palette="" />);
    expect(props).toMatchObject({
      model: '',
      focusIndex: -1,
      progressMs: 0,
      palette: '',
      focusable: false,
      pointerEvents: 'none',
    });
    expect(
      Object.entries(props).filter(
        ([k, v]) => k !== 'children' && v === undefined,
      ),
    ).toEqual([]);
  });

  it('passes the model, focus, time and palette straight through', () => {
    const props = nativeProps(
      <AstraPlayerPrompt
        model={
          'exitConfirm\u001fStop Playback?\u001f\u001e\u001eStay\u001fLeave'
        }
        focusIndex={1}
        progressMs={8000}
        palette="accent=#4CC9F0FF"
      />,
    );
    expect(props).toMatchObject({
      model: 'exitConfirm\u001fStop Playback?\u001f\u001e\u001eStay\u001fLeave',
      focusIndex: 1,
      progressMs: 8000,
      palette: 'accent=#4CC9F0FF',
    });
  });
});
