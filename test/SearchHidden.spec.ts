import {searchMedia} from '../src/screens/SearchScreen/searchMedia';
import {searchItems} from '../src/services/jellyfin';

jest.mock('../src/services/jellyfin', () => ({
  searchItems: jest.fn(async (_u, _t, _id, _term, parentId?: string) => [
    {id: `item-${parentId ?? 'all'}`, name: 'Sample', type: 'Movie'},
  ]),
}));

const session = {
  serverUrl: 'https://example.test',
  accessToken: 'sample-token',
  userId: 'sample-user',
};
const libraries = [
  {id: 'L1', name: 'Films', type: 'movies'},
  {id: 'L2', name: 'Private', type: 'movies'},
];

beforeEach(() => jest.clearAllMocks());

it('searches only the visible libraries when one is hidden', async () => {
  const results = await searchMedia(session, 'ab', libraries, ['L2']);
  expect(jest.mocked(searchItems).mock.calls.map((call) => call[4])).toEqual([
    'L1',
  ]);
  expect(results.map(({id}) => id)).toEqual(['item-L1']);
});

it('makes one search when nothing is hidden', async () => {
  await searchMedia(session, 'ab', libraries, []);
  expect(jest.mocked(searchItems).mock.calls.map((call) => call[4])).toEqual([
    undefined,
  ]);
});

it('searches nothing while the library list is unknown and one is hidden', async () => {
  const results = await searchMedia(session, 'ab', [], ['L2']);
  expect(searchItems).not.toHaveBeenCalled();
  expect(results).toEqual([]);
});
