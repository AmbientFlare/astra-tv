import {buildHomeRows, ROW_HEIGHT} from '../src/screens/HomeScreen/rows';
import {CARD_SIZES} from '../src/screens/HomeScreen/HomeCard';
import type {HomeRowModel} from '../src/screens/HomeScreen/rows';
import type {JellyfinMediaItem} from '../src/services/jellyfin/types';
import type {HomeRowId} from '../src/services/storage/appearance';

const item = (id: string) => ({id} as JellyfinMediaItem);
const setting = (id: HomeRowId, visible = true) => ({id, visible});

describe('buildHomeRows', () => {
  const data = {
    continue: [item('c')],
    onNow: [item('n')],
    latestMovies: [item('m')],
    latestShows: [item('s')],
    favorites: [item('f')],
  };

  it('follows settings order', () => {
    expect(
      buildHomeRows(
        [setting('latestShows'), setting('continue'), setting('latestMovies')],
        data,
        [],
      ).map((row) => row.id),
    ).toEqual(['latestShows', 'continue', 'latestMovies']);
  });

  it('drops hidden and empty rows, including empty Favorites and On Now', () => {
    expect(
      buildHomeRows(
        [
          setting('continue', false),
          setting('onNow'),
          setting('favorites'),
          setting('latestMovies'),
        ],
        {...data, onNow: [], favorites: [], latestMovies: []},
        [],
      ),
    ).toEqual([]);
  });

  it('places extra library rows after Favorites', () => {
    const extra: HomeRowModel = {
      id: 'lib:x',
      title: 'Latest in Sample',
      shape: 'poster',
      items: [item('x')],
    };
    expect(
      buildHomeRows([setting('latestMovies'), setting('favorites')], data, [
        extra,
      ]).map((row) => row.id),
    ).toEqual(['latestMovies', 'favorites', 'lib:x']);
  });

  it('keeps Latest Music last, after library rows the settings do not place', () => {
    const extra: HomeRowModel = {
      id: 'lib:x',
      title: 'Latest in Sample',
      shape: 'poster',
      items: [item('x')],
    };
    const settings = [setting('favorites'), setting('latestMusic')];
    const withAlbums = {...data, latestMusic: [item('a')]};
    expect(
      buildHomeRows(settings, withAlbums, [extra]).map((row) => row.id),
    ).toEqual(['favorites', 'lib:x', 'latestMusic']);
    // Music moved up on purpose stays where it was put.
    expect(
      buildHomeRows([...settings].reverse(), withAlbums, [extra]).map(
        (row) => row.id,
      ),
    ).toEqual(['latestMusic', 'favorites', 'lib:x']);
  });

  it('preserves configured extra row titles and suppresses hidden extra rows', () => {
    const pin: HomeRowModel = {
      id: 'pin:p',
      title: 'Sample Collection',
      shape: 'poster',
      items: [item('p')],
    };
    const library: HomeRowModel = {...pin, id: 'lib:l'};
    const rows = buildHomeRows(
      [setting('pin:p'), setting('favorites'), setting('lib:l', false)],
      data,
      [library, pin],
    );
    expect(rows.map((row) => row.id)).toEqual(['pin:p', 'favorites']);
    expect(rows[0].title).toBe('Sample Collection');
  });
});

describe('the Latest Music row', () => {
  it('is built square, after Latest Shows, from album data', () => {
    const rows = buildHomeRows(
      [setting('latestShows'), setting('latestMusic'), setting('favorites')],
      {
        latestShows: [item('s')],
        latestMusic: [item('a')],
        favorites: [item('f')],
      },
      [],
    );
    expect(rows.map(({id}) => id)).toEqual([
      'latestShows',
      'latestMusic',
      'favorites',
    ]);
    expect(rows[1]).toMatchObject({shape: 'square', title: 'Latest Music'});
  });

  it('sends See all to the Albums tab', () => {
    const albums = Array.from({length: 21}, (_, i) => item(`a${i}`));
    const [row] = buildHomeRows(
      [setting('latestMusic')],
      {latestMusic: albums},
      [],
      {
        libraries: [{id: 'M', name: 'Music', type: 'music'}],
        hiddenIds: [],
      },
    );
    expect(row.seeAll).toEqual({kind: 'music', tab: 'albums'});
    expect(row.items).toHaveLength(20);
  });
});

describe('row measurements', () => {
  it('sizes cards to read from across a room', () => {
    // Enlarged from the spec's 140 x 79 and 80 x 120 after viewing at 7 ft.
    expect(CARD_SIZES).toEqual({
      landscape: {width: 176, height: 99},
      poster: {width: 100, height: 150},
      channel: {width: 176, height: 99},
      square: {width: 150, height: 150},
    });
  });

  it('uses card dimensions plus the footer for each row shape', () => {
    expect(ROW_HEIGHT).toEqual({
      landscape: 133,
      poster: 184,
      channel: 133,
      square: 184,
    });
  });
});
