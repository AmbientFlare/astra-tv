/**
 * The detail pages' shared rows keep their cards when the page draws again
 * with fresh handlers, as a series page does each time an episode takes
 * focus. Names and titles here are invented.
 */
import React from 'react';
import {act, render} from '@testing-library/react-native';
import {CastRow} from '../src/components/detail/CastRow';
import {SimilarRow} from '../src/components/detail/SimilarRow';
import type {JellyfinMediaItem} from '../src/services/jellyfin';

const mockRenders = new Map<string, number>();
const mockLatestProps = new Map<string, Record<string, any>>();
const mockCount = (id: string, props: Record<string, any>) => {
  mockRenders.set(id, (mockRenders.get(id) ?? 0) + 1);
  mockLatestProps.set(id, props);
};

jest.mock('../src/screens/HomeScreen/HomeCard', () => {
  const MockReact = require('react');
  const {View: MockView} = require('react-native');
  const actual = jest.requireActual('../src/screens/HomeScreen/HomeCard');
  return {
    CARD_SIZES: actual.CARD_SIZES,
    HomeCard: MockReact.memo((props: Record<string, any>) => {
      mockCount(props.testID, props);
      return MockReact.createElement(MockView, {testID: props.testID});
    }),
  };
});

// A cast card is a press target; the stand-in has no memo of its own, so
// its count goes up each time the card around it draws again.
jest.mock('@astra/home-native', () => {
  const MockReact = require('react');
  const actual = jest.requireActual('@astra/home-native');
  return {
    ...actual,
    AstraPressTarget: MockReact.forwardRef((props: any, ref: any) => {
      mockCount(props.testID, props);
      return MockReact.createElement(actual.AstraPressTarget, {...props, ref});
    }),
  };
});

const items: JellyfinMediaItem[] = Array.from({length: 5}, (_, index) => ({
  id: `item-${index}`,
  name: `Sample Movie ${index}`,
  type: 'Movie',
  imageUrl: `http://media.invalid/${index}.jpg`,
}));

const people = Array.from({length: 4}, (_, index) => ({
  id: `person-${index}`,
  name: `Ada Example ${index}`,
  type: 'Actor',
}));

const cards = {current: new Map()};

const redrawnSince = (before: Map<string, number>) =>
  [...before.keys()].filter((id) => mockRenders.get(id) !== before.get(id));

beforeEach(() => {
  mockRenders.clear();
  mockLatestProps.clear();
  cards.current.clear();
});

describe('similar row redraws', () => {
  const row = (handlers: {
    onSelectItem(item: JellyfinMediaItem): void;
    onMenuItem(item: JellyfinMediaItem, target: unknown): void;
    onFocusArea(): void;
  }) => <SimilarRow items={items} cards={cards} {...handlers} />;

  it('leaves its cards alone when the page hands over fresh handlers', () => {
    const screen = render(
      row({
        onSelectItem: () => undefined,
        onMenuItem: () => undefined,
        onFocusArea: () => undefined,
      }),
    );
    const before = new Map(mockRenders);
    expect(before.get('similar-card-item-3')).toBe(1);

    screen.rerender(
      row({
        onSelectItem: () => undefined,
        onMenuItem: () => undefined,
        onFocusArea: () => undefined,
      }),
    );
    expect(redrawnSince(before)).toEqual([]);
  });

  it("calls the page's latest handlers with the card's item", () => {
    const first = jest.fn();
    const screen = render(
      row({onSelectItem: first, onMenuItem: first, onFocusArea: first}),
    );
    const onSelectItem = jest.fn();
    const onMenuItem = jest.fn();
    const onFocusArea = jest.fn();
    screen.rerender(row({onSelectItem, onMenuItem, onFocusArea}));
    const card = mockLatestProps.get('similar-card-item-2')!;
    const node = {requestTVFocus: jest.fn()};
    act(() => {
      card.focusRef(node);
      card.onFocus();
      card.onPress();
      card.onLongPress();
    });
    expect(first).not.toHaveBeenCalled();
    expect(cards.current.get('item-2')).toBe(node);
    expect(onFocusArea).toHaveBeenCalled();
    expect(onSelectItem).toHaveBeenCalledWith(items[2]);
    expect(onMenuItem).toHaveBeenCalledWith(items[2], node);
    act(() => card.focusRef(null));
    expect(cards.current.has('item-2')).toBe(false);
  });
});

describe('cast row redraws', () => {
  it('leaves the people who stay alone when the page draws again', () => {
    const screen = render(
      <CastRow
        people={people}
        onSelectPerson={() => undefined}
        onFocusArea={() => undefined}
      />,
    );
    const before = new Map(mockRenders);
    expect(before.get('cast-card-person-2')).toBe(1);

    // A fresh list with the same people, as a series page builds per episode.
    screen.rerender(
      <CastRow
        people={[...people]}
        onSelectPerson={() => undefined}
        onFocusArea={() => undefined}
      />,
    );
    expect(redrawnSince(before)).toEqual([]);
  });

  it("calls the page's latest handlers with the card's person", () => {
    const first = jest.fn();
    const screen = render(
      <CastRow people={people} onSelectPerson={first} onFocusArea={first} />,
    );
    const onSelectPerson = jest.fn();
    const onFocusArea = jest.fn();
    screen.rerender(
      <CastRow
        people={people}
        onSelectPerson={onSelectPerson}
        onFocusArea={onFocusArea}
      />,
    );
    const card = mockLatestProps.get('cast-card-person-1')!;
    act(() => {
      card.onFocus();
      card.onPress();
    });
    expect(first).not.toHaveBeenCalled();
    expect(onFocusArea).toHaveBeenCalled();
    expect(onSelectPerson).toHaveBeenCalledWith(people[1]);
  });
});
