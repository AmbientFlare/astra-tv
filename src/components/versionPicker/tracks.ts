import {t} from '../../i18n';
import type {JellyfinMediaSource} from '../../services/jellyfin/types';
import type {VersionOption} from './versions';

type Stream = NonNullable<JellyfinMediaSource['MediaStreams']>[number];

/** The id of the "no subtitles" row; also the index the server reads as Off. */
export const SUBTITLES_OFF = -1;

const streamsOf = (source: JellyfinMediaSource | undefined, type: string) =>
  (source?.MediaStreams ?? []).filter(
    (stream) => stream.Type === type && stream.Index !== undefined,
  );

export const audioStreams = (source: JellyfinMediaSource | undefined) =>
  streamsOf(source, 'Audio');

export const subtitleStreams = (source: JellyfinMediaSource | undefined) =>
  streamsOf(source, 'Subtitle');

const channelLabel = (channels: number | undefined): string | undefined =>
  channels === undefined
    ? undefined
    : channels === 2
    ? '2.0'
    : channels === 6
    ? '5.1'
    : channels === 8
    ? '7.1'
    : `${channels}ch`;

const rowFor = (stream: Stream, selected: boolean): VersionOption => ({
  id: String(stream.Index),
  selected,
  name: `${selected ? '✓ ' : ''}${
    stream.DisplayTitle ??
    stream.Title ??
    stream.Language ??
    stream.Codec ??
    t('detail.trackFallbackName', {n: stream.Index as number})
  }`,
  detail: [
    stream.Codec?.toUpperCase(),
    channelLabel(stream.Channels),
    stream.Language,
  ]
    .filter(Boolean)
    .join(' · '),
});

/** The stream playing when the viewer has not chosen: the default, else the first. */
export const defaultAudioIndex = (
  source: JellyfinMediaSource | undefined,
): number | undefined => {
  const streams = audioStreams(source);
  return (streams.find((stream) => stream.IsDefault) ?? streams[0])?.Index;
};

/** One row per audio stream of the source; the current one carries a check. */
export const audioOptions = (
  source: JellyfinMediaSource | undefined,
  chosen: number | undefined,
): VersionOption[] => {
  const current = chosen ?? defaultAudioIndex(source);
  return audioStreams(source).map((stream) =>
    rowFor(stream, stream.Index === current),
  );
};

/** Off, then one row per subtitle stream; with no choice nothing is checked. */
export const subtitleOptions = (
  source: JellyfinMediaSource | undefined,
  chosen: number | undefined,
): VersionOption[] => [
  {
    id: String(SUBTITLES_OFF),
    name: `${chosen === SUBTITLES_OFF ? '✓ ' : ''}${t('detail.subtitlesOff')}`,
    detail: '',
    selected: chosen === SUBTITLES_OFF,
  },
  ...subtitleStreams(source).map((stream) =>
    rowFor(stream, stream.Index === chosen),
  ),
];
