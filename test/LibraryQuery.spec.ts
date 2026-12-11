import {toItemsQuery} from '../src/screens/LibraryScreen/libraryQuery';

describe('toItemsQuery', () => {
  const filters = {unwatched: true, fourKHdr: true, favorites: true};
  it('maps sorting and active filters to Jellyfin options', () => {
    expect(toItemsQuery('random', true, filters)).toMatchObject({
      sortBy: 'random',
      sortDescending: false,
      filters: ['IsUnplayed', 'IsFavorite'],
      is4K: true,
    });
    expect(toItemsQuery('name', false, filters)).toMatchObject({
      sortBy: 'name',
      sortDescending: true,
    });
  });
});
