import {act, renderHook} from '@testing-library/react-native';
import {usePosterActions} from '../src/components/posterActions/usePosterActions';
import {setFavorite, setPlayed} from '../src/services/jellyfin/reporting';
import type {JellyfinMediaItem} from '../src/services/jellyfin/types';

jest.mock('../src/services/jellyfin/reporting', () => ({
  setFavorite: jest.fn(),
  setPlayed: jest.fn(),
}));

const session = {serverUrl: 'http://x', accessToken: 't', userId: 'u'};
const item = {
  id: 'm1',
  name: 'Invented Title',
  type: 'Movie',
  isPlayed: false,
  isFavorite: false,
  resumePositionTicks: 500,
} as JellyfinMediaItem;

beforeEach(() => jest.resetAllMocks());

it('marks watched optimistically and keeps it on success', async () => {
  (setPlayed as jest.Mock).mockResolvedValue(undefined);
  const onItemChanged = jest.fn();
  const {result} = renderHook(() => usePosterActions(session, onItemChanged));
  let outcome: string | undefined;
  await act(async () => {
    outcome = await result.current.run('markWatched', item);
  });
  expect(outcome).toBe('done');
  expect(setPlayed).toHaveBeenCalledWith('http://x', 't', 'u', 'm1', true);
  expect(onItemChanged).toHaveBeenCalledTimes(1);
  expect(onItemChanged).toHaveBeenCalledWith({
    id: 'm1',
    isPlayed: true,
    resumePositionTicks: 0,
  });
});

it('reverts the patch and returns failed when the server call rejects', async () => {
  (setPlayed as jest.Mock).mockRejectedValue(new Error('no'));
  const onItemChanged = jest.fn();
  const {result} = renderHook(() => usePosterActions(session, onItemChanged));
  let outcome: string | undefined;
  await act(async () => {
    outcome = await result.current.run('markWatched', item);
  });
  expect(outcome).toBe('failed');
  expect(onItemChanged).toHaveBeenNthCalledWith(1, {
    id: 'm1',
    isPlayed: true,
    resumePositionTicks: 0,
  });
  expect(onItemChanged).toHaveBeenNthCalledWith(2, {
    id: 'm1',
    isPlayed: false,
    resumePositionTicks: 500,
  });
});

it('favorite toggles isFavorite', async () => {
  (setFavorite as jest.Mock).mockResolvedValue(undefined);
  const onItemChanged = jest.fn();
  const {result} = renderHook(() => usePosterActions(session, onItemChanged));
  await act(async () => {
    await result.current.run('favorite', item);
  });
  expect(setFavorite).toHaveBeenCalledWith('http://x', 't', 'u', 'm1', true);
  expect(onItemChanged).toHaveBeenCalledWith({id: 'm1', isFavorite: true});
  await act(async () => {
    await result.current.run('unfavorite', {...item, isFavorite: true});
  });
  expect(setFavorite).toHaveBeenLastCalledWith(
    'http://x',
    't',
    'u',
    'm1',
    false,
  );
  expect(onItemChanged).toHaveBeenLastCalledWith({id: 'm1', isFavorite: false});
});
