import {getAuthHeaders, type JellyfinStreamInfo} from '../jellyfin';

/**
 * Starts the next shuffled title's transcode in the last seconds of the one
 * playing, by asking the server for its first segment. The server begins
 * work on the first segment request, so the next player finds it ready
 * instead of waiting for it.
 *
 * This cannot stop the title that is playing: the server stops a device's
 * transcodes by play session, and every PlaybackInfo answer opens a new
 * one. A warm-up nobody uses is stopped by the server's own idle timer
 * (about a minute with no requests).
 */

const TAG = /^\s*#/;

/** The first entry of an HLS playlist, or undefined when it lists none. */
export const firstUri = (playlist: string): string | undefined =>
  playlist
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0 && !TAG.test(line));

/** An entry resolved against the URL of the playlist it came from. */
export const resolveUri = (uri: string, playlistUrl: string): string =>
  new URL(uri, playlistUrl).toString();

/** Only a stream the server builds as it plays has anything to start. */
export const needsWarmup = (
  stream: Pick<JellyfinStreamInfo, 'url' | 'playMethod' | 'isLive'>,
): boolean =>
  !stream.isLive &&
  stream.playMethod !== 'DirectPlay' &&
  /\.m3u8(?:$|\?)/i.test(stream.url);

export interface WarmupTransport {
  fetchText: (url: string) => Promise<string>;
  /** Resolves once the server has answered; the body is not needed. */
  fetchSegment: (url: string) => Promise<void>;
}

const WARMUP_TIMEOUT_MS = 20_000;

/** True once the first segment was answered; false on any failure. */
export const warmTranscode = async (
  masterUrl: string,
  transport: WarmupTransport,
): Promise<boolean> => {
  try {
    const variant = firstUri(await transport.fetchText(masterUrl));
    if (!variant) {
      return false;
    }
    const mediaUrl = resolveUri(variant, masterUrl);
    const segment = firstUri(await transport.fetchText(mediaUrl));
    if (!segment) {
      return false;
    }
    await transport.fetchSegment(resolveUri(segment, mediaUrl));
    return true;
  } catch {
    return false;
  }
};

/** The transport the app uses: the viewer's token, no segment body kept. */
export const serverTransport = (accessToken: string): WarmupTransport => {
  const headers = getAuthHeaders(accessToken);
  return {
    fetchText: async (url) => {
      const response = await fetch(url, {headers});
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      return response.text();
    },
    // XHR, so the request can end as soon as the headers arrive: by then the
    // server has made the segment, and the stick has no use for its bytes.
    fetchSegment: (url) =>
      new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        const timer = setTimeout(() => {
          xhr.abort();
          reject(new Error('timeout'));
        }, WARMUP_TIMEOUT_MS);
        xhr.onreadystatechange = () => {
          if (xhr.readyState >= 2) {
            clearTimeout(timer);
            const ok = xhr.status >= 200 && xhr.status < 300;
            xhr.onreadystatechange = null;
            xhr.abort();
            if (ok) {
              resolve();
            } else {
              reject(new Error(`HTTP ${xhr.status}`));
            }
          }
        };
        xhr.onerror = () => {
          clearTimeout(timer);
          reject(new Error('network'));
        };
        xhr.open('GET', url);
        Object.entries(headers).forEach(([name, value]) =>
          xhr.setRequestHeader(name, value),
        );
        xhr.send();
      }),
  };
};
