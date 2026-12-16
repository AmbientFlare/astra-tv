export interface TrimmedHlsPlaylist {
  playlist: string;
  skippedDurationSeconds: number;
  skippedSegments: number;
  /**
   * Rewritten header, newline-terminated. Everything after it is a verbatim
   * suffix of the source, which lets callers copy rather than rebuild.
   */
  header: string;
  /** 0-based index of the first retained line, counting LF-delimited lines. */
  firstKeptLineIndex: number;
}

/**
 * Byte offset at which a 0-based, LF-delimited line begins.
 *
 * Scans with the native `indexOf` rather than a per-byte loop: only the
 * dropped prefix is traversed, and it stays out of the interpreter. UTF-8
 * continuation bytes are never 0x0A, so counting newline bytes gives correct
 * line boundaries whatever the encoding.
 *
 * Returns -1 when the line does not exist.
 */
export const byteOffsetOfLine = (
  bytes: Uint8Array,
  lineIndex: number,
): number => {
  if (lineIndex <= 0) {
    return 0;
  }
  let offset = 0;
  for (let seen = 0; seen < lineIndex; seen += 1) {
    const next = bytes.indexOf(0x0a, offset);
    if (next < 0) {
      return -1;
    }
    offset = next + 1;
  }
  return offset;
};

/**
 * Jellyfin exposes dynamic HLS as a virtual VOD playlist. Requesting segment
 * N makes the server seek FFmpeg directly to that part of the source. Trim
 * entries before the logical resume point so Shaka requests N immediately
 * instead of downloading/appending segments 0..N first.
 */
export const trimHlsMediaPlaylistForResume = (
  playlist: string,
  resumeSeconds: number,
): TrimmedHlsPlaylist | null => {
  if (!(resumeSeconds > 0) || !playlist.includes('#EXTINF:')) {
    return null;
  }

  const lines = playlist.split(/\r?\n/);
  const segments: Array<{
    duration: number;
    endLine: number;
    startLine: number;
  }> = [];
  let pendingExtInfLine = -1;
  let pendingDuration = 0;

  lines.forEach((line, index) => {
    if (line.startsWith('#EXTINF:')) {
      pendingExtInfLine = index;
      pendingDuration = Number(line.slice('#EXTINF:'.length).split(',', 1)[0]);
      return;
    }

    if (
      pendingExtInfLine >= 0 &&
      line.length > 0 &&
      !line.startsWith('#') &&
      Number.isFinite(pendingDuration) &&
      pendingDuration > 0
    ) {
      segments.push({
        duration: pendingDuration,
        endLine: index,
        startLine: pendingExtInfLine,
      });
      pendingExtInfLine = -1;
      pendingDuration = 0;
    }
  });

  if (segments.length < 2) {
    return null;
  }

  let skippedDurationSeconds = 0;
  let skippedSegments = 0;
  while (
    skippedSegments + 1 < segments.length &&
    skippedDurationSeconds + segments[skippedSegments].duration <= resumeSeconds
  ) {
    skippedDurationSeconds += segments[skippedSegments].duration;
    skippedSegments += 1;
  }

  if (skippedSegments === 0) {
    return null;
  }

  const firstKeptLine = segments[skippedSegments].startLine;
  const prefix = lines.slice(0, segments[0].startLine);
  const oldSequenceIndex = prefix.findIndex((line) =>
    line.startsWith('#EXT-X-MEDIA-SEQUENCE:'),
  );
  if (oldSequenceIndex >= 0) {
    const oldSequence = Number(prefix[oldSequenceIndex].split(':', 2)[1]);
    prefix[oldSequenceIndex] = `#EXT-X-MEDIA-SEQUENCE:${
      (Number.isFinite(oldSequence) ? oldSequence : 0) + skippedSegments
    }`;
  } else {
    const headerIndex = Math.max(0, prefix.indexOf('#EXTM3U'));
    prefix.splice(
      headerIndex + 1,
      0,
      `#EXT-X-MEDIA-SEQUENCE:${skippedSegments}`,
    );
  }

  return {
    playlist: [...prefix, ...lines.slice(firstKeptLine)].join('\n'),
    skippedDurationSeconds,
    skippedSegments,
    header: prefix.length ? `${prefix.join('\n')}\n` : '',
    firstKeptLineIndex: firstKeptLine,
  };
};

// HLS control tags and decimal durations are ASCII. If the platform decoder
// fails, a one-byte representation keeps line breaks and opaque URI bytes
// intact without needing to interpret any titles or query strings.
export const playlistByteString = (bytes: Uint8Array): string => {
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += 1024) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + 1024)));
  }
  return chunks.join('');
};

/** Keep segment URIs byte-for-byte, including UTF-8 and Windows line endings. */
export function encodeByCopy(source: Uint8Array, trimmed: TrimmedHlsPlaylist) {
  const cutOffset = byteOffsetOfLine(source, trimmed.firstKeptLineIndex);
  if (cutOffset < 0) return null;
  let header = trimmed.header;
  if (Array.from(header).some((ch) => ch.charCodeAt(0) > 127)) {
    // Only control tags change. Keep non-ASCII key and init URIs intact.
    const raw = trimHlsMediaPlaylistForResume(
      playlistByteString(source),
      trimmed.skippedDurationSeconds,
    );
    if (!raw || raw.firstKeptLineIndex !== trimmed.firstKeptLineIndex)
      return null;
    header = raw.header;
  }
  const suffix = source.subarray(cutOffset);
  const out = new Uint8Array(header.length + suffix.length);
  for (let i = 0; i < header.length; i++) out[i] = header.charCodeAt(i);
  out.set(suffix, header.length);
  return out;
}
