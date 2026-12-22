import {act, renderHook} from '@testing-library/react-native';

import {useTrackChoices} from '../src/components/detail/useTrackChoices';
import {useStartEpisodeDetail} from '../src/screens/SeriesScreen/useStartEpisodeDetail';
import {getItemDetails} from '../src/services/jellyfin';
import type {JellyfinMediaItem} from '../src/services/jellyfin/types';
import type {ServerProfile} from '../src/services/storage';

jest.mock('../src/services/jellyfin', () => ({
  ...jest.requireActual('../src/services/jellyfin'),
  getItemDetails: jest.fn(),
}));

jest.mock('../src/services/storage', () => ({
  ...jest.requireActual('../src/services/storage'),
  readVersionPick: async () => undefined,
}));

const profile = {
  accessToken: 't',
  serverUrl: 'https://media.example.com',
  userId: 'user-1',
} as ServerProfile;

const streams = [
  {Type: 'Audio', Index: 1},
  {Type: 'Audio', Index: 2},
];
const episode = (id: string) =>
  ({
    id,
    name: `Sample ${id}`,
    type: 'Episode',
    mediaSources: [
      {Id: `${id}-a`, MediaStreams: streams},
      {Id: `${id}-b`, MediaStreams: streams},
    ],
  } as JellyfinMediaItem);

const flush = () =>
  act(async () => {
    for (let turn = 0; turn < 6; turn += 1) {
      await Promise.resolve();
    }
  });

describe('track choices follow the episode', () => {
  it('reset when the start episode changes', async () => {
    const {result, rerender} = renderHook(
      ({item}: {item: JellyfinMediaItem}) => useTrackChoices(item),
      {initialProps: {item: episode('e1')}},
    );
    await flush();
    act(() => {
      result.current.pickSource('e1-b');
      result.current.setAudioIndex(2);
      result.current.setSubtitleIndex(-1);
    });
    expect(result.current.pickedSourceId).toBe('e1-b');

    rerender({item: episode('e2')});
    await flush();
    expect(result.current.pickedSourceId).toBeUndefined();
    expect(result.current.audioIndex).toBeUndefined();
    expect(result.current.subtitleIndex).toBeUndefined();
    expect(result.current.source?.Id).toBe('e2-a');
  });
});

describe('useStartEpisodeDetail', () => {
  beforeEach(() => {
    (getItemDetails as jest.Mock).mockReset();
    (getItemDetails as jest.Mock).mockImplementation(
      async (_u, _t, _user, id: string) => episode(id),
    );
  });

  it('has nothing until the details arrive, then again after a change', async () => {
    const {result, rerender} = renderHook(
      ({item}: {item: JellyfinMediaItem | null}) =>
        useStartEpisodeDetail(item, profile),
      {initialProps: {item: {...episode('e1'), mediaSources: []}}},
    );
    expect(result.current).toBeNull();
    await flush();
    expect(result.current?.id).toBe('e1');
    expect(result.current?.mediaSources).toHaveLength(2);

    rerender({item: {...episode('e2'), mediaSources: []}});
    expect(result.current).toBeNull();
    await flush();
    expect(result.current?.id).toBe('e2');
    expect(getItemDetails).toHaveBeenCalledTimes(2);
  });

  it('does not ask again when the list already carried the streams', async () => {
    const {result} = renderHook(() =>
      useStartEpisodeDetail(episode('e1'), profile),
    );
    await flush();
    expect(result.current?.id).toBe('e1');
    expect(getItemDetails).not.toHaveBeenCalled();
  });
});
