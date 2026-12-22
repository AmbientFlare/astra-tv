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
import {useCardNodes} from '../src/screens/LibraryScreen/useCardNodes';
import {useLatestCallbacks} from '../src/hooks/useLatestCallbacks';

const mockRenders = new Map<string, number>();
const mockLatestProps = new Map<string, Record<string, any>>();
let mockCardBuilds = 0;

jest.mock('../src/screens/LibraryScreen/libraryCard', () => {
  const actual = jest.requireActual('../src/screens/LibraryScreen/libraryCard');
  return {
    ...actual,
    libraryCard: (...args: unknown[]) => {
      mockCardBuilds += 1;
      return actual.libraryCard(...args);
    },
  };
});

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
  items?: JellyfinMediaItem[];
  focusedIndex: number;
  onFocusCard: (item: JellyfinMediaItem, index: number) => void;
  onPressCard: (item: JellyfinMediaItem) => void;
  onMenuCard: (item: JellyfinMediaItem) => void;
}) => {
  const cards = useCardNodes(props.focusedIndex);
  // The screen hands the grid handlers that keep their identity.
  const handlers = useLatestCallbacks({
    onFocusCard: props.onFocusCard,
    onPressCard: props.onPressCard,
    onMenuCard: props.onMenuCard,
    onEndReached: () => undefined,
  });
  return (
    <LibraryGrid
      items={props.items ?? items}
      view="posters"
      gridRef={gridRef}
      cards={cards}
      {...handlers}
    />
  );
};
const gridRef = {current: null};

describe('library grid redraws', () => {
  beforeEach(() => {
    mockRenders.clear();
    mockLatestProps.clear();
    mockCardBuilds = 0;
  });

  it('reserves room for the expanded native poster and its outline', () => {
    render(
      <Grid
        focusedIndex={0}
        onFocusCard={jest.fn()}
        onPressCard={jest.fn()}
        onMenuCard={jest.fn()}
      />,
    );
    const card = mockLatestProps.get('item-4')!;
    const height = Math.round(150 * card.imageScale);
    const bottom = (height / 2 + 5) * 1.06 - height / 2;
    expect(card.captionGap).toBeGreaterThanOrEqual(bottom + 2);
    expect(mockLatestProps.get('item-0')?.captionGap).toBe(card.captionGap);
  });

  it('draws nothing again when focus moves', () => {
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
    const builds = mockCardBuilds;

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
    expect(redrawn).toEqual([]);
    // Nor does the grid lay its cards out again.
    expect(mockCardBuilds).toBe(builds);
  });

  it('keeps preferring the card it opened on while focus moves', () => {
    // The flag asks the TV to put focus on a card as it appears. The grid
    // reuses card views as it scrolls, so a flag that follows focus pulls
    // focus onto whichever view takes that card and throws the grid about.
    const screen = render(
      <Grid
        focusedIndex={0}
        onFocusCard={() => undefined}
        onPressCard={() => undefined}
        onMenuCard={() => undefined}
      />,
    );
    screen.rerender(
      <Grid
        focusedIndex={4}
        onFocusCard={() => undefined}
        onPressCard={() => undefined}
        onMenuCard={() => undefined}
      />,
    );
    const preferred = [...mockLatestProps.entries()]
      .filter(([, props]) => props.preferredFocus)
      .map(([id]) => id);
    expect(preferred).toEqual(['item-0']);
  });

  it('prefers the card focus is on when the list starts over', () => {
    const screen = render(
      <Grid
        focusedIndex={0}
        onFocusCard={() => undefined}
        onPressCard={() => undefined}
        onMenuCard={() => undefined}
      />,
    );
    // A new sort brings in a new list with focus on one of its cards.
    const page = items.map((item) => ({...item, id: `next-${item.id}`}));
    mockLatestProps.clear();
    screen.rerender(
      <Grid
        items={page}
        focusedIndex={2}
        onFocusCard={() => undefined}
        onPressCard={() => undefined}
        onMenuCard={() => undefined}
      />,
    );
    const preferred = [...mockLatestProps.entries()]
      .filter(([, props]) => props.preferredFocus)
      .map(([id]) => id);
    expect(preferred).toEqual(['next-item-2']);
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
