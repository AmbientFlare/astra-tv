import React from 'react';
import {fireEvent, render} from '@testing-library/react-native';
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
  it('gives the stage the backdrop and nothing else to write', () => {
    const view = render(
      <DetailBackdrop backdropUrl="https://x/b.jpg" accent="#7B61FF" />,
    );
    expect(view.getByTestId('detail-backdrop')).toBeTruthy();
    const stage = view.getByTestId('native-host');
    expect(stage.props.hasItem).toBe(true);
    expect(stage.props.title).toBe('');
    expect(stage.props.variant).toBe('hero');
    expect(stage.props.backdropUrl).toContain('https://x/b.jpg');
  });

  it('draws nothing without a backdrop', () => {
    const view = render(<DetailBackdrop accent="#7B61FF" />);
    expect(view.toJSON()).toBeNull();
  });
});
