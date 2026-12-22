import {t} from '../../i18n';
import type {
  JellyfinMediaItem,
  JellyfinMediaSource,
} from '../../services/jellyfin/types';
import {formatRuntimeShort} from '../../utils/duration';

export interface VersionOption {
  id: string;
  name: string;
  detail: string;
  /** The one in use now; the picker opens on it. */
  selected?: boolean;
}

const BYTES_PER_GB = 1024 ** 3;

const resolutionLabel = (width: number): string =>
  width >= 3200
    ? '4K'
    : width >= 1800
    ? '1080p'
    : width >= 1200
    ? '720p'
    : 'SD';

const describe = (source: JellyfinMediaSource): string => {
  const streams = source.MediaStreams ?? [];
  const video = streams.find((stream) => stream.Type === 'Video');
  const audio = streams.find((stream) => stream.Type === 'Audio');
  const range = video?.VideoRangeType;

  return [
    video?.Width ? resolutionLabel(video.Width) : undefined,
    range && range !== 'SDR' ? range : undefined,
    audio?.DisplayTitle,
    source.Size
      ? `${(source.Size / BYTES_PER_GB).toFixed(1)} GB`
      : formatRuntimeShort(source.RunTimeTicks),
  ]
    .filter(Boolean)
    .join(' · ');
};

/**
 * One option per media source that has an id, in the order the server sent
 * them. The one being played, when known, is marked.
 */
export const versionOptions = (
  item: JellyfinMediaItem,
  currentId?: string,
): VersionOption[] =>
  (item.mediaSources ?? [])
    .filter((source) => source.Id)
    .map((source, index) => ({
      id: source.Id as string,
      name: source.Name || t('version.fallbackName', {n: index + 1}),
      detail: describe(source),
      selected: currentId !== undefined && source.Id === currentId,
    }));

export const hasVersions = (item: JellyfinMediaItem): boolean =>
  versionOptions(item).length > 1;
