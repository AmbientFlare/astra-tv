/**
 * Characterization tests for detail-screen routing.
 *
 * Every media card in the app routes through detailRouteForItem, so a change
 * here silently moves taps across the whole app. The table below is the
 * contract: it records where each item type goes today, including the types
 * that reach a screen with little to show. Change a row only on purpose.
 */
import {
  detailRouteForItem,
  DetailRoute,
  RoutableItem,
  seriesTargetForItem,
} from '../src/navigation/itemRoute';

describe('detailRouteForItem: every type the API can return', () => {
  // [name, expected route, item] so the generated test titles read cleanly.
  const cases: Array<[string, DetailRoute, RoutableItem]> = [
    // Video items with a detail screen of their own.
    ['Movie', 'detail', {type: 'Movie'}],
    ['Series', 'series', {type: 'Series', isFolder: true}],
    [
      'Season',
      'series',
      {type: 'Season', isFolder: true, seriesId: 'series-1'},
    ],
    [
      'Season known only by its parent',
      'series',
      {type: 'Season', isFolder: true, parentId: 'series-1'},
    ],
    ['Season with no series', 'detail', {type: 'Season', isFolder: true}],
    ['Video', 'detail', {type: 'Video'}],
    ['MusicVideo', 'detail', {type: 'MusicVideo'}],
    ['Trailer', 'detail', {type: 'Trailer'}],

    // An episode opens its series, on that episode.
    ['Episode', 'series', {type: 'Episode', seriesId: 'series-1'}],
    ['Episode with no series', 'detail', {type: 'Episode'}],

    // Containers with no detail screen: browse into them instead.
    ['Folder', 'library', {type: 'Folder', isFolder: true}],
    ['CollectionFolder', 'library', {type: 'CollectionFolder', isFolder: true}],
    ['UserView', 'library', {type: 'UserView', isFolder: true}],
    ['BoxSet', 'library', {type: 'BoxSet', isFolder: true}],
    ['Channel', 'library', {type: 'Channel', isFolder: true}],
    [
      'ChannelFolderItem',
      'library',
      {type: 'ChannelFolderItem', isFolder: true},
    ],

    // An album opens the album screen, from Home's music row or anywhere.
    ['MusicAlbum', 'musicAlbum', {type: 'MusicAlbum', isFolder: true}],

    // Other music and photos are reached through their own screens, so
    // these fall through to the generic detail screen. Recorded, not
    // endorsed — see the note below this table.
    ['MusicArtist', 'detail', {type: 'MusicArtist', isFolder: true}],
    ['Audio', 'detail', {type: 'Audio'}],
    ['Playlist', 'detail', {type: 'Playlist', isFolder: true}],
    ['Photo', 'detail', {type: 'Photo'}],
    ['PhotoAlbum', 'detail', {type: 'PhotoAlbum', isFolder: true}],

    // Anything the app has never heard of still has somewhere to go.
    ['unknown type', 'detail', {type: 'SomethingNew'}],
    ['no type at all', 'detail', {}],
    ['undefined type', 'detail', {type: undefined}],
  ];

  it.each(cases)('routes %s to the %s screen', (_name, expected, item) => {
    expect(detailRouteForItem(item)).toBe(expected);
  });

  it('never returns anything outside the known route set', () => {
    const routes = new Set(cases.map(([, , item]) => detailRouteForItem(item)));

    routes.forEach((route) => {
      expect(['detail', 'series', 'library', 'musicAlbum']).toContain(route);
    });
  });

  it('ignores isFolder on its own — the type decides', () => {
    // Series and Season are folders that must NOT browse as libraries; a
    // plain Folder must. Only the type separates them.
    expect(detailRouteForItem({type: 'Series', isFolder: true})).toBe('series');
    expect(detailRouteForItem({type: 'Folder', isFolder: true})).toBe(
      'library',
    );
    expect(detailRouteForItem({type: 'Folder', isFolder: false})).toBe(
      'library',
    );
  });
});

describe('seriesTargetForItem', () => {
  it('opens a series as itself', () => {
    expect(seriesTargetForItem({type: 'Series', id: 'series-1'})).toEqual({
      seriesId: 'series-1',
    });
  });

  it('opens an episode on its series, season and itself', () => {
    expect(
      seriesTargetForItem({
        type: 'Episode',
        id: 'e1',
        seriesId: 'series-1',
        parentId: 'season-1',
      }),
    ).toEqual({
      seriesId: 'series-1',
      initialSeasonId: 'season-1',
      focusEpisodeId: 'e1',
    });
  });

  it('opens a season on that season, by series or parent id', () => {
    expect(
      seriesTargetForItem({type: 'Season', id: 's2', seriesId: 'series-1'}),
    ).toEqual({seriesId: 'series-1', initialSeasonId: 's2'});
    expect(
      seriesTargetForItem({type: 'Season', id: 's2', parentId: 'series-1'}),
    ).toEqual({seriesId: 'series-1', initialSeasonId: 's2'});
  });

  it('has no target for an episode with no series', () => {
    expect(seriesTargetForItem({type: 'Episode', id: 'e1'})).toBeNull();
  });
});
