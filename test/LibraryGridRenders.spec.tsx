/**
 * Moving focus across the library grid redraws only the cards whose focus
 * changed. Every card is native art with its own picture, so redrawing a
 * screenful of them on each D-pad press is what makes a grid feel slow.
 * Titles here are invented.
 */
import React from 'react';
import {act, render} from '@testing-library/react-native';
import type {JellyfinMediaItem} from '../src/services/jellyfin';
import {LibraryGrid} from '../src/screens/LibraryScreen/LibraryGrid';

const mockRenders = new Map<string, number>();
const mockLatestProps = new Map<string, Record<string, any>>();

jest.mock('@amazon-devices/react-native-kepler', () => {
  const MockReact = require('react');
  const {View: MockView} = require('react-native');
  return {
    TVFocusGuideView: (props: Record<string, unknown>) =>
      MockReact.createElement(MockView, props),
  };
});

jest.mock('../src/screens/HomeScreen/HomeCard', () => {
  const MockReact = require('react');
  const {View: MockView} = require('react-native');
  const actual = jest.requireActual('../src/screens/HomeScreen/HomeCard');
  return {
    CARD_SIZES: actual.CARD_SIZES,
    HomeCard: MockReact.memo((props: Record<string, any>) => {
      mockRenders.set(props.id, (mockRenders.get(props.id) ?? 0) + 1);
      mockLatestProps.set(props.id, props);
      return MockReact.createElement(MockView, {testID: props.testID});
    }),
  };
});

const items: JellyfinMediaItem[] = Array.from({length: 12}, (_, index) => ({
  id: `item-${index}`,
  name: `Sample Movie ${index}`,
  type: 'Movie',
  imageUrl: `http://media.invalid/${index}.jpg`,
  productionYear: 2000 + index,
}));

const Grid = (props: {
  focusedIndex: number;
  onFocusCard: (item: JellyfinMediaItem, index: number) => void;
  onPressCard: (item: JellyfinMediaItem) => void;
  onMenuCard: (item: JellyfinMediaItem) => void;
}) => (
  <LibraryGrid
    items={items}
    view="posters"
    gridRef={{current: null}}
    focusedCardRef={refs.focused}
    firstCardRef={refs.first}
    onEndReached={() => undefined}
    {...props}
  />
);
const refs = {focused: {current: null}, first: {current: null}};

describe('library grid redraws', () => {
  beforeEach(() => {
    mockRenders.clear();
    mockLatestProps.clear();
  });

  it('redraws only the cards whose focus changed when focus moves', () => {
    const screen = render(
      <Grid
        focusedIndex={0}
        onFocusCard={() => undefined}
        onPressCard={() => undefined}
        onMenuCard={() => undefined}
      />,
    );
    const before = new Map(mockRenders);
    expect(before.get('item-5')).toBe(1);

    // The screen hands over fresh handlers on each draw, as it does today.
    screen.rerender(
      <Grid
        focusedIndex={1}
        onFocusCard={() => undefined}
        onPressCard={() => undefined}
        onMenuCard={() => undefined}
      />,
    );

    const redrawn = [...mockRenders.keys()].filter(
      (id) => mockRenders.get(id) !== before.get(id),
    );
    expect(redrawn.sort()).toEqual(['item-0', 'item-1']);
  });

  it("calls the screen's latest handlers with the card's item and place", () => {
    const first = jest.fn();
    const screen = render(
      <Grid
        focusedIndex={0}
        onFocusCard={first}
        onPressCard={first}
        onMenuCard={first}
      />,
    );
    const onFocusCard = jest.fn();
    const onPressCard = jest.fn();
    const onMenuCard = jest.fn();
    screen.rerender(
      <Grid
        focusedIndex={0}
        onFocusCard={onFocusCard}
        onPressCard={onPressCard}
        onMenuCard={onMenuCard}
      />,
    );
    const card = mockLatestProps.get('item-4')!;
    act(() => {
      card.onFocus();
      card.onPress();
      card.onLongPress();
    });
    expect(first).not.toHaveBeenCalled();
    expect(onFocusCard).toHaveBeenCalledWith(items[4], 4);
    expect(onPressCard).toHaveBeenCalledWith(items[4]);
    expect(onMenuCard).toHaveBeenCalledWith(items[4]);
  });
});
