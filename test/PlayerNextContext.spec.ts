import {renderHook, waitFor} from '@testing-library/react-native';
import {useEpisodeContext} from '../src/screens/PlayerScreen/useEpisodeContext';
import {getAdjacentEpisodes, getItemDetails} from '../src/services/jellyfin';
import {nextInCollection} from '../src/services/jellyfin/collections';
import type {PlayOrder} from '../src/screens/LibraryScreen/playOrder';

jest.mock('../src/services/jellyfin', () => ({
  getAdjacentEpisodes: jest.fn(),
  getEpisodes: jest.fn(async () => []),
  getItemDetails: jest.fn(),
  getMediaSegments: jest.fn(async () => []),
}));
jest.mock('../src/services/jellyfin/collections', () => ({
  nextInCollection: jest.fn(async () => null),
}));
jest.mock('../src/services/storage', () => ({
  getUserPreferences: jest.fn(async () => ({})),
}));
jest.mock('../src/services/logging/trace', () => ({trace: jest.fn()}));

const film = (id: string, type = 'Movie'): any => ({
  id,
  type,
  name: `Sample Film ${id}`,
});
const episode = (id: string, indexNumber: number): any => ({
  id,
  type: 'Episode',
  name: `Sample Show ${id}`,
  seriesId: 'series-a',
  parentId: 'season-a',
  parentIndexNumber: 1,
  indexNumber,
});

const run = (current: any, playOrder?: PlayOrder) =>
  renderHook(() =>
    useEpisodeContext({
      accessToken: 't',
      item: current,
      serverUrl: 'http://example.test',
      userId: 'u',
      onPreferences: jest.fn(),
      playOrder,
    }),
  );

const idle = () => new Promise((resolve) => setTimeout(resolve, 20));

describe('Next from a play order', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (nextInCollection as jest.Mock).mockResolvedValue(null);
    (getItemDetails as jest.Mock).mockImplementation(async (...args) =>
      film(args[3]),
    );
    (getAdjacentEpisodes as jest.Mock).mockResolvedValue([
      episode('e1', 1),
      episode('e2', 2),
    ]);
  });

  it('the id after this one in the order is next', async () => {
    const {result} = run(film('a'), {ids: ['a', 'b', 'c']});
    await waitFor(() => expect(result.current.nextEpisode?.id).toBe('b'));
    expect(nextInCollection).not.toHaveBeenCalled();
  });

  it('at the end of the order the source supplies more', async () => {
    const source = {next: jest.fn(async () => ['d']), restart: jest.fn()};
    const {result} = run(film('c'), {ids: ['a', 'b', 'c'], source});
    await waitFor(() => expect(result.current.nextEpisode?.id).toBe('d'));
    expect(result.current.nextPlayOrderIds).toEqual(['d']);
  });

  it('an item outside the order (a trailer) has no next', async () => {
    const {result} = run(film('t', 'Trailer'), {ids: ['a', 'b']});
    await idle();
    expect(result.current.nextEpisode).toBeNull();
    expect(nextInCollection).not.toHaveBeenCalled();
  });

  it('a source that rejects is no next', async () => {
    const source = {
      next: jest.fn(async () => {
        throw new Error('offline');
      }),
      restart: jest.fn(),
    };
    const {result} = run(film('c'), {ids: ['c'], source});
    await idle();
    expect(result.current.nextEpisode).toBeNull();
  });

  it('an episode with a play order still gets its next episode', async () => {
    const {result} = run(episode('e1', 1), {ids: ['e1', 'x']});
    await waitFor(() => expect(result.current.nextEpisode?.id).toBe('e2'));
    expect(getAdjacentEpisodes).toHaveBeenCalled();
  });

  it('a film with no order asks its collection', async () => {
    (nextInCollection as jest.Mock).mockResolvedValue('n');
    const {result} = run(film('m'));
    await waitFor(() => expect(result.current.nextEpisode?.id).toBe('n'));
    expect(nextInCollection).toHaveBeenCalledWith(
      'http://example.test',
      't',
      'u',
      'm',
    );
  });

  it('a film with no collection has no next', async () => {
    const {result} = run(film('m'));
    await idle();
    expect(nextInCollection).toHaveBeenCalled();
    expect(result.current.nextEpisode).toBeNull();
  });
});
