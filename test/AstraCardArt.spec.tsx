import React from 'react';
import {render} from '@testing-library/react-native';
import {AstraCardArt, cardImageUrl} from '@astra/home-native';

const nativeProps = (ui: React.ReactElement) =>
  render(ui).getByTestId('native-host').props;

describe('cardImageUrl', () => {
  it('asks the server for art at twice the drawn size', () => {
    const url = cardImageUrl('https://x/Items/1/Images/Primary', 80, 120);
    expect(url).toContain('fillWidth=160');
    expect(url).toContain('fillHeight=240');
    expect(url).toContain('quality=80');
  });

  it('keeps the query the URL already has', () => {
    const url = cardImageUrl(
      'https://x/Items/1/Images/Primary?tag=abc',
      140,
      79,
    );
    expect(url).toContain('tag=abc');
    expect(url).toContain('fillWidth=280');
    expect(url).toContain('fillHeight=158');
    expect(url.split('?')).toHaveLength(2);
  });
});

describe('AstraCardArt', () => {
  const base = {width: 80, height: 120, focused: false, accent: '#7B61FF'};

  it('passes focus and the accent to the native view', () => {
    const props = nativeProps(<AstraCardArt {...base} focused />);
    expect(props.focused).toBe(true);
    expect(props.accent).toBe('#7B61FF');
  });

  it('keeps progress between 0 and 1', () => {
    expect(
      nativeProps(<AstraCardArt {...base} progress={1.4} />).progress,
    ).toBe(1);
    expect(
      nativeProps(<AstraCardArt {...base} progress={-0.2} />).progress,
    ).toBe(0);
    expect(
      nativeProps(<AstraCardArt {...base} progress={0.35} />).progress,
    ).toBe(0.35);
  });

  it('draws no bar when there is no progress', () => {
    const props = nativeProps(<AstraCardArt {...base} />);
    expect('progress' in props).toBe(false);
  });

  it('passes the poster-on-blur fit, its fill and the dim flag', () => {
    const props = nativeProps(
      <AstraCardArt
        {...base}
        fit="posterOnBlur"
        fillUrl="https://x/Items/1/Images/Primary?fillWidth=96"
        dim
      />,
    );
    expect(props.fit).toBe('posterOnBlur');
    expect(props.fillUrl).toBe('https://x/Items/1/Images/Primary?fillWidth=96');
    expect(props.dim).toBe(true);
  });

  it('sizes itself and tells native its size in dp', () => {
    const props = nativeProps(<AstraCardArt {...base} />);
    expect(props.dpWidth).toBe(80);
    expect(props.style).toEqual(
      expect.arrayContaining([
        expect.objectContaining({width: 80, height: 120}),
      ]),
    );
  });
});
