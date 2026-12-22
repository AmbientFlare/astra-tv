import React from 'react';
import {act, render} from '@testing-library/react-native';
import {AstraSplash} from '../packages/astra-home-native/src/AstraSplash';
import {AstraOnboarding} from '../packages/astra-home-native/src/AstraOnboarding';

const host = (screen: ReturnType<typeof render>) =>
  screen.getByTestId('native-host');

describe('AstraSplash', () => {
  it('passes the picture, caption and shown state to the native view', () => {
    const screen = render(
      <AstraSplash
        source="file:///pkg/assets/splash_1080.jpg"
        caption="Loading Astra"
        shown
      />,
    );
    const props = host(screen).props;
    expect(props.source).toBe('file:///pkg/assets/splash_1080.jpg');
    expect(props.caption).toBe('Loading Astra');
    expect(props.shown).toBe(true);
    expect(props.focusable).toBe(false);
  });

  it('reports onHidden when the native fade ends', () => {
    const onHidden = jest.fn();
    const screen = render(
      <AstraSplash source="x" caption="" shown={false} onHidden={onHidden} />,
    );
    expect(host(screen).props.shown).toBe(false);
    act(() => {
      host(screen).props.onHidden({nativeEvent: {}});
    });
    expect(onHidden).toHaveBeenCalledTimes(1);
  });

  it('reports onShown once the picture is on screen', () => {
    const onShown = jest.fn();
    const screen = render(
      <AstraSplash source="x" caption="" shown onShown={onShown} />,
    );
    act(() => {
      host(screen).props.onShown({nativeEvent: {}});
    });
    expect(onShown).toHaveBeenCalledTimes(1);
  });
});

describe('AstraOnboarding', () => {
  it('passes the page description through', () => {
    const screen = render(
      <AstraOnboarding
        model={'header\tTitle\t\t'}
        palette="accent=#7B61FF"
        page="language"
        focus={2}
        direction={1}
      />,
    );
    const props = host(screen).props;
    expect(props).toMatchObject({
      model: 'header\tTitle\t\t',
      palette: 'accent=#7B61FF',
      page: 'language',
      focus: 2,
      direction: 1,
      focusable: false,
    });
  });
});
