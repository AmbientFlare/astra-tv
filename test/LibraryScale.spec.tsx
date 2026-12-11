import React from 'react';
import {StyleSheet} from 'react-native';
import {render, screen} from '@testing-library/react-native';
import {AlphaBar} from '../src/screens/LibraryScreen/AlphaBar';
import {LibraryPills} from '../src/screens/LibraryScreen/LibraryPills';
import {LibraryGrid} from '../src/screens/LibraryScreen/LibraryGrid';
import {ALPHA_KEYS} from '../src/screens/LibraryScreen/alphaIndex';
import type {JellyfinMediaItem} from '../src/services/jellyfin/types';

// The library page at the scale of the rest of the redesign (search, movie
// page): ~11 dp text, ~28 dp pills, and posters given the width of the page.
const flat = (node: {props: {style?: unknown}}): Record<string, any> =>
  StyleSheet.flatten(node.props.style as never) ?? {};

describe('library page scale', () => {
  it('keeps the A–Z bar a narrow column that cannot take the posters’ room', () => {
    render(
      <AlphaBar
        activeLetter="A"
        keyRefs={{current: {}}}
        focusedRef={{current: false}}
        onFocusLetter={() => {}}
        onPress={() => {}}
      />,
    );
    const column = flat(screen.getByTestId('library-alpha-column'));
    expect(column.width).toBeLessThanOrEqual(24);
    expect(column.flexGrow ?? 0).toBe(0);
    expect(column.flexShrink).toBe(0);
  });

  it('draws small letters, and the whole A–Z fits down one screen', () => {
    render(
      <AlphaBar
        activeLetter="A"
        keyRefs={{current: {}}}
        focusedRef={{current: false}}
        onFocusLetter={() => {}}
        onPress={() => {}}
      />,
    );
    const key = screen.getByTestId('library-alpha-B');
    const letter = screen.getByText('B');
    expect(flat(letter).fontSize).toBeLessThanOrEqual(10);
    expect(
      (flat(key).height as number) * ALPHA_KEYS.length,
    ).toBeLessThanOrEqual(460);
  });

  it('keeps the Search, Filter and Sort pills small', () => {
    render(
      <LibraryPills
        searchActive={false}
        filterCount={0}
        sort="name"
        ascending
        pillRefs={{current: {}}}
        onOpen={() => {}}
      />,
    );
    const pill = flat(screen.getByTestId('library-filter-button'));
    expect(pill.minHeight).toBeLessThanOrEqual(28);
    expect(flat(screen.getByText('Filter')).fontSize).toBeLessThanOrEqual(11);
  });

  it('captions posters at the size search uses', () => {
    const item = {
      id: 'm1',
      name: 'Sample Movie',
      type: 'Movie',
      productionYear: 2001,
    } as JellyfinMediaItem;
    render(
      <LibraryGrid
        items={[item]}
        view="posters"
        gridRef={{current: null}}
        cards={{
          refFor: () => () => undefined,
          focusedIndexRef: {current: 0},
          focusedCardRef: {current: null},
          firstCardRef: {current: null},
          nodeAt: () => null,
        }}
        onFocusCard={() => {}}
        onPressCard={() => {}}
        onMenuCard={() => {}}
        onEndReached={() => {}}
      />,
    );
    expect(flat(screen.getByText('Sample Movie')).fontSize).toBe(11);
  });
});
