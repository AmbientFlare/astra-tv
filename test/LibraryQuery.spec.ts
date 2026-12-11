import {
  activeFilterCount,
  EMPTY_FILTERS,
  initialLibraryState,
  toItemsQuery,
} from '../src/screens/LibraryScreen/libraryQuery';

describe('toItemsQuery', () => {
  const filters = {
    ...EMPTY_FILTERS,
    watched: 'unwatched' as const,
    quality: '4k' as const,
    favorites: true,
  };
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

  it('counts each active filter once', () => {
    expect(
      activeFilterCount({
        ...EMPTY_FILTERS,
        genreIds: ['g1', 'g2'],
        watched: 'unwatched',
        hasSubtitles: true,
      }),
    ).toBe(3);
    expect(activeFilterCount(EMPTY_FILTERS)).toBe(0);
  });

  it('turns a decade into its ten years', () => {
    expect(
      toItemsQuery('name', true, {...EMPTY_FILTERS, decades: [1990]}).years,
    ).toEqual([1990, 1991, 1992, 1993, 1994, 1995, 1996, 1997, 1998, 1999]);
  });

  it('asks for played items when filtering watched', () => {
    expect(
      toItemsQuery('name', true, {...EMPTY_FILTERS, watched: 'watched'})
        .filters,
    ).toEqual(['IsPlayed']);
  });

  it('maps quality, ratings, genres and subtitles', () => {
    const q = toItemsQuery('name', true, {
      ...EMPTY_FILTERS,
      quality: 'hd',
      hasSubtitles: true,
      ratings: ['PG'],
      genreIds: ['g1'],
    });
    expect(q.isHD).toBe(true);
    expect(q.is4K).toBeUndefined();
    expect(q.hasSubtitles).toBe(true);
    expect(q.officialRatings).toEqual(['PG']);
    expect(q.genreIds).toEqual(['g1']);
  });

  it('sends nothing for the empty filters', () => {
    const q = toItemsQuery('name', true, EMPTY_FILTERS);
    expect(q.filters).toBeUndefined();
    expect(q.years).toBeUndefined();
    expect(q.genreIds).toBeUndefined();
  });
});

describe('initialLibraryState', () => {
  it('keeps old entry-point filters working', () => {
    expect(
      initialLibraryState(undefined, undefined, {
        unwatched: true,
        fourKHdr: true,
      }).filters,
    ).toMatchObject({watched: 'unwatched', quality: '4k'});
  });

  it('reads a session saved in the old shape', () => {
    expect(
      initialLibraryState({
        sortBy: 'name',
        sortDescending: false,
        filterUnwatched: true,
        filterFavorites: true,
        filterFourKHdr: true,
      }).filters,
    ).toMatchObject({watched: 'unwatched', favorites: true, quality: '4k'});
  });
});
