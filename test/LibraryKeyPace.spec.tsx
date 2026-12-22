import fs from 'fs';
import path from 'path';
import React from 'react';
import {render, screen} from '@testing-library/react-native';
import {FlashList} from '@shopify/flash-list';
import {AstraKeyPace} from '@astra/home-native';
import {
  LibraryGrid,
  ROW_PACE_MS,
} from '../src/screens/LibraryScreen/LibraryGrid';
import type {JellyfinMediaItem} from '../src/services/jellyfin/types';

const nativeDir = path.join(__dirname, '../packages/astra-home-native');
const read = (file: string) =>
  fs.readFileSync(path.join(nativeDir, file), 'utf8');

const items = Array.from({length: 30}, (_, i) => ({
  id: `item-${i}`,
  name: `Sample ${i}`,
  type: 'Movie',
})) as JellyfinMediaItem[];

describe('a held UP or DOWN in the library grid', () => {
  it('moves through a box that lets one row through per pace', () => {
    render(
      <LibraryGrid
        items={items}
        view="posters"
        gridRef={{current: null}}
        cards={{
          refFor: () => () => undefined,
          focusedIndexRef: {current: 0},
          focusedCardRef: {current: null},
          firstCardRef: {current: null},
        }}
        onFocusCard={() => {}}
        onPressCard={() => {}}
        onMenuCard={() => {}}
        onEndReached={() => {}}
      />,
    );
    const box = screen.UNSAFE_getByType(AstraKeyPace as any);
    expect(box.props.verticalPaceMs).toBe(ROW_PACE_MS);
    expect(ROW_PACE_MS).toBeGreaterThanOrEqual(200);
    // The list sits inside, so the box sees each key before the list does.
    expect(box.findAllByType(FlashList)).toHaveLength(1);
  });

  it('is a native box that drops UP and DOWN repeats that come too soon', () => {
    const source = read('kepler/pace/AstraKeyPaceViewManager.cpp');
    expect(source).toMatch(/"verticalPaceMs"/);
    expect(source).toMatch(/KeyCode::UP\.value/);
    expect(source).toMatch(/KeyCode::DOWN\.value/);
    expect(source).toMatch(/KeyState::REPEAT/);
    expect(source).toMatch(/dispatchKeyEvent/);
  });

  it('is registered with React Native and the native module', () => {
    expect(read('src/AstraKeyPaceSpec.ts')).toMatch(/verticalPaceMs: true/);
    expect(read('kepler/ViewManagerFactory.cpp')).toMatch(/"AstraKeyPace"/);
    expect(read('react-native.config.js')).toMatch(/'AstraKeyPace'/);
    expect(read('CMakeLists.txt')).toMatch(
      /kepler\/pace\/AstraKeyPaceViewManager\.cpp/,
    );
  });
});
