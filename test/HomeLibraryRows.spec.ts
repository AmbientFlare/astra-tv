import {
  isExcludedFromLibraryRows,
  selectExtraLibraryRows,
} from '../src/screens/HomeScreen/libraryRows';
import type {JellyfinLibrary} from '../src/services/jellyfin';

const library = (id: string, name: string, type?: string): JellyfinLibrary => ({
  id,
  name,
  type,
});

describe('per-library Home rows', () => {
  it.each([
    ['Movies', false],
    ['TVShows', false],
    ['Music', false],
    ['Playlists', true],
    ['LiveTV', true],
    ['homevideos', false],
    ['boxsets', false],
    ['books', false],
    ['somethingnew', false],
  ] as const)('classifies the %s view for Home', (type, excluded) => {
    expect(isExcludedFromLibraryRows(library('id', 'Name', type))).toBe(
      excluded,
    );
  });

  it('gives selected movie, show and collection libraries named rows', () => {
    expect(
      selectExtraLibraryRows([
        library('movies-a', 'Films', 'movies'),
        library('shows-a', 'Drama', 'tvshows'),
        library('sets', 'Collections', 'boxsets'),
      ]),
    ).toEqual([
      {libraryId: 'movies-a', title: 'Latest in Films'},
      {libraryId: 'shows-a', title: 'Latest in Drama'},
      {libraryId: 'sets', title: 'Latest in Collections'},
    ]);
  });

  it('keeps multiple libraries of the same type and more than four rows', () => {
    const libraries = Array.from({length: 7}, (_, index) =>
      library(`movies-${index}`, `Films ${index}`, 'movies'),
    );

    expect(selectExtraLibraryRows(libraries)).toHaveLength(7);
    expect(
      selectExtraLibraryRows(libraries).map(({libraryId}) => libraryId),
    ).toEqual(libraries.map(({id}) => id));
  });

  it('collapses repeated library ids and excludes dedicated Live TV and playlist views', () => {
    const eligible = library('same-id', 'Films', 'movies');
    expect(
      selectExtraLibraryRows([
        eligible,
        {...eligible, name: 'Duplicate record'},
        library('live', 'Live TV', 'livetv'),
        library('playlist', 'Playlists', 'playlists'),
      ]),
    ).toEqual([{libraryId: 'same-id', title: 'Latest in Films'}]);
    expect(
      isExcludedFromLibraryRows(library('live', 'Live TV', 'LiveTV')),
    ).toBe(true);
  });

  it('includes an untyped folder and ignores a missing id', () => {
    expect(
      selectExtraLibraryRows([library('folder', 'Clips'), library('', 'Bad')]),
    ).toEqual([{libraryId: 'folder', title: 'Latest in Clips'}]);
  });

  it('has no generated rows without libraries', () => {
    expect(selectExtraLibraryRows([])).toEqual([]);
  });

  it('honors the music setting', () => {
    expect(
      selectExtraLibraryRows(
        [
          library('music', 'Music', 'music'),
          library('movies', 'Films', 'movies'),
        ],
        false,
      ).map(({libraryId}) => libraryId),
    ).toEqual(['movies']);
  });
});
