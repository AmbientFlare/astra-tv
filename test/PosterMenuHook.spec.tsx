import {act, renderHook} from '@testing-library/react-native';

import {usePosterMenu} from '../src/components/posterActions/usePosterMenu';
import type {JellyfinMediaItem} from '../src/services/jellyfin/types';
import {setPlayed} from '../src/services/jellyfin/reporting';
import type {ServerProfile} from '../src/services/storage';

jest.mock('../src/services/jellyfin/reporting', () => ({
  setFavorite: jest.fn(async () => undefined),
  setPlayed: jest.fn(async () => undefined),
}));

const profile = {
  accessToken: 'token',
  serverUrl: 'https://media.example.com',
  userId: 'user-1',
} as ServerProfile;

const item = (id: string, extra: Partial<JellyfinMediaItem> = {}) =>
  ({id, name: `Sample ${id}`, type: 'Movie', ...extra} as JellyfinMediaItem);

const target = {
  measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) =>
    cb(10, 20, 100, 150),
};

const setup = () => {
  const focusCard = jest.fn();
  const play = jest.fn();
  const openItem = jest.fn();
  const hook = renderHook(() =>
    usePosterMenu({serverProfile: profile, play, openItem, focusCard}),
  );
  return {hook, focusCard, play, openItem};
};

describe('usePosterMenu', () => {
  it('opens on an opaque key with the item and the measured anchor', async () => {
    const {hook} = setup();
    await act(async () => {
      await hook.result.current.openMenu('grid', item('a'), target);
    });
    expect(hook.result.current.layer.menu).toMatchObject({
      key: 'grid',
      item: {id: 'a'},
      anchor: {x: 10, y: 20, width: 100, height: 150},
    });
  });

  it('shows a watched mark at once, through patchItems', async () => {
    const {hook} = setup();
    const items = [item('a'), item('b')];
    await act(async () => {
      await hook.result.current.openMenu('grid', items[0], target);
    });
    await act(async () => {
      await hook.result.current.layer.onSelect('markWatched');
    });
    expect(setPlayed).toHaveBeenCalledWith(
      profile.serverUrl,
      profile.accessToken,
      profile.userId,
      'a',
      true,
    );
    const patched = hook.result.current.patchItems(items);
    expect(patched[0].isPlayed).toBe(true);
    expect(patched[1]).toBe(items[1]);
    expect(hook.result.current.patch(items[0]).isPlayed).toBe(true);
  });

  it('hands back the same list while nothing is patched', () => {
    const {hook} = setup();
    const items = [item('a')];
    expect(hook.result.current.patchItems(items)).toBe(items);
  });

  it('closing puts focus back on the card by key and id', async () => {
    const {hook, focusCard} = setup();
    await act(async () => {
      await hook.result.current.openMenu('grid', item('a'), target);
    });
    jest.useFakeTimers();
    act(() => hook.result.current.layer.onClose());
    act(() => {
      jest.runAllTimers();
    });
    jest.useRealTimers();
    expect(focusCard).toHaveBeenCalledWith('grid', 'a');
    expect(hook.result.current.layer.menu).toBeNull();
  });

  it('plays the item, with options, from the menu', async () => {
    const {hook, play} = setup();
    await act(async () => {
      await hook.result.current.openMenu('grid', item('a'), target);
    });
    await act(async () => {
      await hook.result.current.layer.onSelect('restart');
    });
    expect(play).toHaveBeenCalledWith(expect.objectContaining({id: 'a'}), {
      fromStart: true,
    });
  });
});
