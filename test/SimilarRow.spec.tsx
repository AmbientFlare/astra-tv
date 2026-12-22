import React from 'react';
import {StyleSheet} from 'react-native';
import {fireEvent, render} from '@testing-library/react-native';
import {EdgeScrim} from '../src/components/detail/EdgeScrim';
import {colors} from '../src/theme';
import {DetailBackdrop} from '../src/components/detail/DetailBackdrop';
import {SimilarRow} from '../src/components/detail/SimilarRow';

const items = [
  {id: 's1', name: 'Sample One', type: 'Movie', productionYear: 2001},
  {id: 's2', name: 'Sample Two', type: 'Movie'},
];

describe('SimilarRow', () => {
  it('empty list renders nothing', () => {
    const view = render(
      <SimilarRow
        items={[]}
        cards={{current: new Map()}}
        onSelectItem={jest.fn()}
        onMenuItem={jest.fn()}
      />,
    );
    expect(view.toJSON()).toBeNull();
  });

  it('opens an item on press and the menu on hold, from that card', () => {
    const onSelectItem = jest.fn();
    const onMenuItem = jest.fn();
    const cards = {current: new Map<string, any>()};
    const view = render(
      <SimilarRow
        items={items}
        cards={cards}
        onSelectItem={onSelectItem}
        onMenuItem={onMenuItem}
      />,
    );
    expect(view.getByText('More Like This')).toBeTruthy();
    fireEvent.press(view.getByTestId('similar-card-s1'));
    expect(onSelectItem).toHaveBeenCalledWith(items[0]);
    fireEvent(view.getByTestId('similar-card-s2'), 'longPress', {
      nativeEvent: {reason: 'hold'},
    });
    expect(onMenuItem).toHaveBeenCalledWith(
      items[1],
      cards.current.get('s2') ?? null,
    );
    expect(cards.current.has('s2')).toBe(true);
  });
});

describe('DetailBackdrop', () => {
  it('backdrop fills the screen', () => {
    const view = render(<DetailBackdrop backdropUrl="https://x/b.jpg" />);
    expect(
      StyleSheet.flatten(view.getByTestId('detail-backdrop').props.style),
    ).toMatchObject(StyleSheet.absoluteFillObject);
    expect(view.getByTestId('edge-scrim-left-0')).toBeTruthy();
  });

  it('no URL renders the plain fill', () => {
    const view = render(<DetailBackdrop />);
    const fill = StyleSheet.flatten(
      view.getByTestId('detail-backdrop').props.style,
    );
    expect(fill).toMatchObject({backgroundColor: colors.surface.screen});
    expect(view.queryByTestId('edge-scrim-left-0')).toBeNull();
  });

  // Cast and More Like This sit over the lower half of a one-screen page,
  // so the whole backdrop is dimmed and the bottom darkening reaches higher.
  it('dims the whole backdrop and most of its lower part', () => {
    const view = render(<EdgeScrim />);
    const base = StyleSheet.flatten(
      view.getByTestId('edge-scrim-base').props.style,
    );
    expect(base.opacity as number).toBeGreaterThanOrEqual(0.3);
    const top = StyleSheet.flatten(
      view.getByTestId('edge-scrim-bottom-7').props.style,
    );
    const reach =
      parseFloat(String(top.bottom)) + parseFloat(String(top.height));
    expect(reach).toBeGreaterThanOrEqual(60);
  });

  it('scrim strips fade to transparent', () => {
    const view = render(<EdgeScrim />);
    for (const side of ['left', 'bottom']) {
      const opacity = (i: number) =>
        StyleSheet.flatten(
          view.getByTestId(`edge-scrim-${side}-${i}`).props.style,
        ).opacity as number;
      expect(opacity(0)).toBeGreaterThan(opacity(7));
      expect(opacity(7)).toBe(0);
    }
  });
});
