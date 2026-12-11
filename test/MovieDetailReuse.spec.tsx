/**
 * The movie page's data hook when the page is handed another movie (a pick
 * from More like this): nothing of the last movie stays, and a slow answer
 * for a movie no longer asked for never lands.
 */
import 'react-native';
import {act, renderHook} from '@testing-library/react-native';

import {useMovieDetail} from '../src/screens/MovieScreen/useMovieDetail';
import {getItemDetails, getSimilarItems} from '../src/services/jellyfin';
import type {JellyfinMediaItem} from '../src/services/jellyfin/types';
import {ServerProfile} from '../src/services/storage';

jest.mock('../src/services/jellyfin', () => ({
  ...jest.requireActual('../src/services/jellyfin'),
  getItemDetails: jest.fn(),
  getSimilarItems: jest.fn(),
}));

const profile: ServerProfile = {
  accessToken: 'token-123',
  id: 'server:user',
  lastUsed: 1,
  name: 'Test Server',
  serverType: 'jellyfin',
  serverUrl: 'https://media.example.com',
  userId: 'user-1',
};

const movie = (id: string, name: string) =>
  ({id, name, type: 'Movie'} as JellyfinMediaItem);
const first = movie('m1', 'Sample Film');
const second = movie('m2', 'Other Sample Film');

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return {promise, resolve, reject};
};

const settle = async () => {
  await act(async () => {
    for (let turn = 0; turn < 8; turn += 1) {
      await Promise.resolve();
    }
  });
};

const mockedDetails = getItemDetails as jest.MockedFunction<
  typeof getItemDetails
>;
const mockedSimilar = getSimilarItems as jest.MockedFunction<
  typeof getSimilarItems
>;

beforeEach(() => {
  jest.resetAllMocks();
});

describe('useMovieDetail on a new movie', () => {
  it('drops the last movie and its similar titles while the new one loads', async () => {
    const pending = deferred<JellyfinMediaItem>();
    mockedDetails
      .mockResolvedValueOnce({...first, overview: 'Loaded'})
      .mockReturnValueOnce(pending.promise);
    mockedSimilar
      .mockResolvedValueOnce([movie('s1', 'Sample Pick')])
      .mockReturnValueOnce(new Promise(() => undefined));
    const {result, rerender} = renderHook(
      ({item}: {item: JellyfinMediaItem}) => useMovieDetail(item, profile),
      {initialProps: {item: first}},
    );
    await settle();
    expect(result.current.detail.id).toBe('m1');
    expect(result.current.similar).toHaveLength(1);

    rerender({item: second});
    await settle();
    expect(result.current.detail.id).toBe('m2');
    expect(result.current.similar).toEqual([]);

    // A failed load leaves the movie asked for, not the last one.
    await act(async () => pending.reject(new Error('Request failed')));
    await settle();
    expect(result.current.detail.id).toBe('m2');
  });

  it('a slow answer for the movie left behind does not land', async () => {
    const slow = deferred<JellyfinMediaItem>();
    mockedSimilar.mockResolvedValue([]);
    mockedDetails
      .mockResolvedValueOnce(first)
      .mockReturnValueOnce(slow.promise)
      .mockResolvedValueOnce({...first, overview: 'Back again'});
    const {result, rerender} = renderHook(
      ({item}: {item: JellyfinMediaItem}) => useMovieDetail(item, profile),
      {initialProps: {item: first}},
    );
    await settle();

    // To the second movie, and Back before it answers.
    rerender({item: second});
    await settle();
    rerender({item: first});
    await settle();
    expect(result.current.detail.overview).toBe('Back again');

    await act(async () => slow.resolve(second));
    await settle();
    expect(result.current.detail.id).toBe('m1');
    expect(result.current.isLoading).toBe(false);
  });
});
