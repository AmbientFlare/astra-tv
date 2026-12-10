import React from 'react';
import {StyleSheet} from 'react-native';
import {act, fireEvent, render} from '@testing-library/react-native';

import {PosterMenuLayer} from '../src/components/posterActions/PosterMenuLayer';

jest.mock('@amazon-devices/react-native-kepler', () => {
  const MockReact = require('react');
  const {View} = require('react-native');
  return {
    TVFocusGuideView: (props: Record<string, unknown>) =>
      MockReact.createElement(View, props),
    useTVEventHandler: jest.fn(),
    useKeplerBackHandler: () => ({
      addEventListener: () => ({remove: jest.fn()}),
    }),
  };
});

const item = {
  id: 'e1',
  name: 'Sample Episode',
  type: 'Episode',
  imageUrl: 'https://example.invalid/poster.jpg',
  backdropUrl: 'https://example.invalid/wide.jpg',
} as never;

const renderLayer = (
  anchor: {x: number; y: number; width: number; height: number},
  extra: Record<string, unknown> = {},
) =>
  render(
    <PosterMenuLayer
      accent="#7B61FF"
      actions={[{id: 'details', label: 'Details'}]}
      failed={false}
      menu={{key: 'row', item, anchor, nextUp: null} as never}
      onClose={jest.fn()}
      onClosePicker={jest.fn()}
      onPick={jest.fn()}
      onSelect={jest.fn()}
      options={[]}
      picker={null}
      {...(extra as object)}
    />,
  );

const art = (screen: ReturnType<typeof render>) =>
  screen.getByTestId('poster-menu-card').props.children.props;

describe('PosterMenuLayer', () => {
  it('draws the pop-up over its poster on a screen that starts right of the menu rail', () => {
    // The held card is measured in window terms, but the layer starts where
    // the screen does: the library page sits beside the rail.
    // The RN View mock shares one measureInWindow across every View.
    const nativeMethods = jest.requireActual(
      'react-native/jest/MockNativeMethods',
    ).default;
    const at = (originX: number) => {
      nativeMethods.measureInWindow.mockImplementation(
        (done: (x: number, y: number) => void) => done(originX, 0),
      );
      const screen = render(
        <PosterMenuLayer
          accent="#7B61FF"
          actions={[{id: 'details', label: 'Details'}]}
          failed={false}
          menu={
            {
              key: 'grid',
              item,
              anchor: {x: 300, y: 200, width: 100, height: 150},
              nextUp: null,
            } as never
          }
          onClose={jest.fn()}
          onClosePicker={jest.fn()}
          onPick={jest.fn()}
          onSelect={jest.fn()}
          options={[]}
          picker={null}
        />,
      );
      act(() => {
        fireEvent(screen.getByTestId('poster-menu-origin'), 'layout', {
          nativeEvent: {layout: {x: 0, y: 0, width: 800, height: 540}},
        });
      });
      const card = StyleSheet.flatten(
        screen.getByTestId('poster-menu-card').props.style,
      );
      const panel = StyleSheet.flatten(
        screen.getByTestId('poster-action-menu').props.style,
      );
      screen.unmount();
      return {card: card.left, panel: panel.left};
    };
    const flush = at(0);
    const beside = at(110);
    expect(flush.card).toBe(300);
    expect(beside.card).toBe(190);
    expect(beside.panel).toBe(flush.panel - 110);
    nativeMethods.measureInWindow.mockReset();
  });

  it('redraws a wide card at its measured size with wide art', () => {
    const screen = renderLayer({x: 120, y: 60, width: 190, height: 107});

    expect(art(screen).width).toBe(190);
    expect(art(screen).height).toBe(107);
    expect(art(screen).imageUrl).toContain('wide.jpg');
    expect(
      StyleSheet.flatten(screen.getByTestId('poster-menu-card').props.style),
    ).toMatchObject({left: 120, top: 60});
  });

  it('redraws a tall card at its measured size with poster art', () => {
    const screen = renderLayer({x: 0, y: 0, width: 100, height: 150});

    expect(art(screen).width).toBe(100);
    expect(art(screen).imageUrl).toContain('poster.jpg');
  });

  it('keeps the size a screen gives', () => {
    const screen = renderLayer(
      {x: 0, y: 0, width: 190, height: 107},
      {size: {width: 140, height: 210}},
    );

    expect(art(screen).width).toBe(140);
    expect(art(screen).imageUrl).toContain('poster.jpg');
  });

  it('draws the picture the screen says the card shows', () => {
    const episodeItem = {...(item as object), type: 'Episode'} as never;
    const screen = render(
      <PosterMenuLayer
        accent="#7B61FF"
        actions={[{id: 'details', label: 'Details'}]}
        failed={false}
        menu={
          {
            key: 'episode',
            item: episodeItem,
            anchor: {x: 0, y: 0, width: 256, height: 144},
            nextUp: null,
          } as never
        }
        onClose={jest.fn()}
        onClosePicker={jest.fn()}
        onPick={jest.fn()}
        onSelect={jest.fn()}
        options={[]}
        picker={null}
        artFor={(shown) => (shown as {imageUrl: string}).imageUrl}
      />,
    );

    expect(art(screen).imageUrl).toContain('poster.jpg');
    expect(art(screen).width).toBe(256);
  });

  it('falls back to the shape size when the card was not measured', () => {
    const screen = renderLayer({x: 0, y: 0, width: 0, height: 0});

    expect(art(screen).width).toBe(100);
    expect(art(screen).height).toBe(150);
  });
});
