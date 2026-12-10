import React from 'react';
import {StyleSheet} from 'react-native';
import {render} from '@testing-library/react-native';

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
