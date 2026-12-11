/**
 * In a shuffle the next title's transcode is started in the last seconds of
 * the current one, by asking for its first segment, so the next player finds
 * it ready. It never touches the title that is playing.
 */
import {
  firstUri,
  needsWarmup,
  resolveUri,
  warmTranscode,
} from '../src/services/episodePlayback/transcodeWarmup';

const master = [
  '#EXTM3U',
  '#EXT-X-STREAM-INF:BANDWIDTH=4000000,CODECS="avc1.640028,mp4a.40.2"',
  'main.m3u8?PlaySessionId=next&api_key=k',
].join('\n');
const media = [
  '#EXTM3U',
  '#EXT-X-TARGETDURATION:6',
  '#EXT-X-MAP:URI="hls1/main/-1.mp4?PlaySessionId=next"',
  '#EXTINF:6.0,',
  'hls1/main/0.mp4?PlaySessionId=next&runtimeTicks=0',
  '#EXTINF:6.0,',
  'hls1/main/1.mp4?PlaySessionId=next&runtimeTicks=60000000',
].join('\n');
const masterUrl =
  'https://server.invalid/jf/videos/next-1/master.m3u8?PlaySessionId=next';

describe('transcode warm-up', () => {
  it('takes the first entry of a playlist, skipping tags', () => {
    expect(firstUri(master)).toBe('main.m3u8?PlaySessionId=next&api_key=k');
    expect(firstUri(media)).toBe(
      'hls1/main/0.mp4?PlaySessionId=next&runtimeTicks=0',
    );
    expect(firstUri('#EXTM3U\n')).toBeUndefined();
  });

  it('resolves entries against the playlist they came from', () => {
    expect(resolveUri('main.m3u8?a=1', masterUrl)).toBe(
      'https://server.invalid/jf/videos/next-1/main.m3u8?a=1',
    );
    expect(resolveUri('/videos/x/main.m3u8', masterUrl)).toBe(
      'https://server.invalid/videos/x/main.m3u8',
    );
    expect(resolveUri('https://other.invalid/a.ts', masterUrl)).toBe(
      'https://other.invalid/a.ts',
    );
  });

  it('asks for the master playlist, the media playlist, then the first segment', async () => {
    const asked: string[] = [];
    const fetchText = jest.fn(async (url: string) => {
      asked.push(url);
      return url.includes('master.m3u8') ? master : media;
    });
    const fetchSegment = jest.fn(async (url: string) => {
      asked.push(url);
    });
    await expect(
      warmTranscode(masterUrl, {fetchText, fetchSegment}),
    ).resolves.toBe(true);
    expect(asked).toEqual([
      masterUrl,
      'https://server.invalid/jf/videos/next-1/main.m3u8?PlaySessionId=next&api_key=k',
      'https://server.invalid/jf/videos/next-1/hls1/main/0.mp4?PlaySessionId=next&runtimeTicks=0',
    ]);
  });

  it('gives up quietly when a playlist has nothing in it', async () => {
    const fetchSegment = jest.fn();
    await expect(
      warmTranscode(masterUrl, {
        fetchText: async () => '#EXTM3U\n',
        fetchSegment,
      }),
    ).resolves.toBe(false);
    expect(fetchSegment).not.toHaveBeenCalled();
  });

  it('gives up quietly when the server fails', async () => {
    await expect(
      warmTranscode(masterUrl, {
        fetchText: async () => {
          throw new Error('offline');
        },
        fetchSegment: async () => undefined,
      }),
    ).resolves.toBe(false);
  });

  it('only warms a stream the server builds as it goes', () => {
    const base: any = {url: masterUrl, playMethod: 'Transcode'};
    expect(needsWarmup(base)).toBe(true);
    expect(needsWarmup({...base, playMethod: 'DirectStream'})).toBe(true);
    expect(needsWarmup({...base, playMethod: 'DirectPlay'})).toBe(false);
    expect(
      needsWarmup({
        ...base,
        url: 'https://server.invalid/videos/next-1/stream?static=true',
      }),
    ).toBe(false);
    expect(needsWarmup({...base, isLive: true})).toBe(false);
  });
});
