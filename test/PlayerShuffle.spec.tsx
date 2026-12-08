import {renderHook, waitFor} from '@testing-library/react-native';
import {useEpisodeContext} from '../src/screens/PlayerScreen/useEpisodeContext';
import {getAdjacentEpisodes, getItemDetails} from '../src/services/jellyfin';

jest.mock('../src/services/jellyfin', () => ({
  getAdjacentEpisodes: jest.fn(),
  getEpisodes: jest.fn(async () => []),
  getItemDetails: jest.fn(),
  getMediaSegments: jest.fn(async () => []),
}));
jest.mock('../src/services/storage', () => ({
  getUserPreferences: jest.fn(async () => ({})),
}));
jest.mock('../src/services/logging/trace', () => ({trace: jest.fn()}));

const episode = (id: string, indexNumber: number): any => ({
  id,
  type: 'Episode',
  title: `Invented ${id}`,
  seriesId: 'series-a',
  parentId: 'season-a',
  parentIndexNumber: 1,
  indexNumber,
});

const run = (current: any, shuffleIds?: string[]) =>
  renderHook(() =>
    useEpisodeContext({
      accessToken: 't',
      item: current,
      serverUrl: 'http://example.test',
      userId: 'u',
      onPreferences: jest.fn(),
      shuffleIds,
    }),
  );

describe('player shuffle order', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getItemDetails as jest.Mock).mockImplementation(async (...args) =>
      episode(args[3], 9),
    );
    (getAdjacentEpisodes as jest.Mock).mockResolvedValue([
      episode('e1', 1),
      episode('e2', 2),
    ]);
  });

  it('with a shuffle order the next episode is the next id in it', async () => {
    const {result} = run(episode('c', 3), ['b', 'c', 'a']);
    await waitFor(() => expect(result.current.nextEpisode?.id).toBe('a'));
    expect(getItemDetails).toHaveBeenCalledWith(
      'http://example.test',
      't',
      'u',
      'a',
    );
    expect(getAdjacentEpisodes).not.toHaveBeenCalled();
  });

  it('the last id in the order has no next episode', async () => {
    const {result} = run(episode('a', 3), ['b', 'c', 'a']);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(result.current.nextEpisode).toBeNull();
    expect(getItemDetails).not.toHaveBeenCalled();
  });

  it('an id missing from the order has no next episode', async () => {
    const {result} = run(episode('z', 3), ['b', 'c']);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(result.current.nextEpisode).toBeNull();
  });

  it("without a shuffle order the next episode is today's", async () => {
    const {result} = run(episode('e1', 1));
    await waitFor(() => expect(result.current.nextEpisode?.id).toBe('e2'));
    expect(getItemDetails).not.toHaveBeenCalled();
  });
});
