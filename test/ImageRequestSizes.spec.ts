jest.mock('../src/services/deviceIdentity', () => ({
  initializeDeviceIdentity: jest.fn(async () => 'test-installation'),
  getDeviceId: () => 'test-installation',
}));

import {getPerson} from '../src/services/jellyfin';
import {mapItem} from '../src/services/jellyfin/shared';
import {
  getAlbum,
  getArtist,
  MusicSession,
} from '../src/services/jellyfin/music';
import {
  getRecordings,
  getScheduledRecordings,
  getSeriesRecordings,
  LiveTvSession,
} from '../src/services/jellyfin/liveTv';

const server = 'https://media.example.com';
const session: MusicSession & LiveTvSession = {
  accessToken: 'token-123',
  serverUrl: server,
  userId: 'user-1',
};

const mockFetch = (body: unknown) => {
  global.fetch = jest.fn(async () => ({
    ok: true,
    status: 200,
    text: async () => JSON.stringify(body),
  })) as unknown as typeof fetch;
};

const size = (url: string | undefined) => {
  const params = new URL(url ?? '').searchParams;
  return {
    fillWidth: params.get('fillWidth'),
    fillHeight: params.get('fillHeight'),
  };
};

afterEach(() => {
  jest.restoreAllMocks();
});

describe('image requests are no bigger than they are drawn', () => {
  it('cast photos, drawn 52 dp round, ask for 120 px', () => {
    const item = mapItem(server, 'token-123', {
      Id: 'm1',
      People: [{Id: 'p1', Name: 'Ada Example', Type: 'Actor'}],
    });
    expect(size(item.people?.[0].imageUrl)).toEqual({
      fillWidth: '120',
      fillHeight: '120',
    });
  });

  it('the person page headshot, drawn 114 dp, asks for 240 px', async () => {
    mockFetch({Id: 'p1', Name: 'Ada Example', ImageTags: {Primary: 'abc'}});
    const person = await getPerson(server, 'token-123', 'p1');
    expect(size(person.imageUrl)).toEqual({
      fillWidth: '240',
      fillHeight: '240',
    });
  });

  it('artist art, drawn at most 120 dp, asks for 240 px', async () => {
    mockFetch({Id: 'a1', Name: 'Sample Artist', ImageTags: {Primary: 'x'}});
    const artist = await getArtist(session, 'a1');
    expect(size(artist.imageUrl).fillWidth).toBe('240');
  });

  it('album art, drawn at most 130 dp, asks for 280 px', async () => {
    mockFetch({Id: 'al1', Name: 'Sample Album', ImageTags: {Primary: 'x'}});
    const album = await getAlbum(session, 'al1');
    expect(size(album.imageUrl).fillWidth).toBe('280');
  });

  it('recording art, drawn 120 dp square, asks for 240 px', async () => {
    mockFetch({
      Items: [
        {
          Id: 'r1',
          Name: 'Sample Show',
          StartDate: '2026-10-30T02:00:00Z',
          EndDate: '2026-10-30T02:30:00Z',
          ImageTags: {Primary: 'img'},
        },
      ],
    });
    const [recording] = await getRecordings(session);
    expect(size(recording.imageUrl)).toEqual({
      fillWidth: '240',
      fillHeight: '240',
    });
  });

  it('scheduled and series recordings ask for the same 240 px', async () => {
    mockFetch({
      Items: [
        {
          Id: 't1',
          Name: 'Sample Show',
          Status: 'New',
          StartDate: '2099-11-01T01:00:00Z',
          EndDate: '2099-11-01T01:30:00Z',
          ProgramInfo: {Id: 'p1', ImageTags: {Primary: 'img'}},
        },
      ],
    });
    const [scheduled] = await getScheduledRecordings(session);
    expect(size(scheduled.imageUrl).fillWidth).toBe('240');

    mockFetch({
      Items: [
        {
          Id: 's1',
          Name: 'Sample Show',
          ParentPrimaryImageItemId: 'series-1',
          ParentPrimaryImageTag: 'img',
        },
      ],
    });
    const [series] = await getSeriesRecordings(session);
    expect(size(series.imageUrl).fillWidth).toBe('240');
  });
});
