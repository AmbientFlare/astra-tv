import React from 'react';
import {Image, StyleSheet, Text, View} from 'react-native';
import {JellyfinMediaItem as MediaItem} from '../../services/jellyfin';
import {t, tn} from '../../i18n';
import {colors} from '../../theme';

const formatRuntime = (ticks: number | null): string => {
  if (!ticks) {
    return '';
  }
  const totalMinutes = Math.floor(ticks / 600000000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
};

const formatFileSize = (bytes: number | null): string => {
  if (!bytes) {
    return '';
  }
  return `${(bytes / 1073741824).toFixed(2)} GB`;
};

const formatBitrate = (bps: number | null): string => {
  if (!bps) {
    return '';
  }
  return `${(bps / 1000000).toFixed(1)} Mbps`;
};

const getResolutionLabel = (height: number | null): string => {
  if (!height) {
    return '';
  }
  if (height >= 2160) {
    return '4K';
  }
  if (height >= 1080) {
    return '1080p';
  }
  if (height >= 720) {
    return '720p';
  }
  return `${height}p`;
};

interface LibraryInfoPanelProps {
  item: MediaItem | null;
  serverUrl: string;
  accessToken: string;
}

export const LibraryInfoPanel = ({
  accessToken,
  item,
  serverUrl,
}: LibraryInfoPanelProps) => {
  if (!item) {
    return <View style={styles.empty} />;
  }

  const baseUrl = serverUrl.replace(/\/+$/, '');
  const imageUrl =
    item.backdropImageTags && item.backdropImageTags.length > 0
      ? `${baseUrl}/Items/${
          item.id
        }/Images/Backdrop?maxWidth=800&tag=${encodeURIComponent(
          item.backdropImageTags[0],
        )}&api_key=${encodeURIComponent(accessToken)}`
      : `${baseUrl}/Items/${
          item.id
        }/Images/Primary?maxWidth=400&api_key=${encodeURIComponent(
          accessToken,
        )}`;
  const metadata = [
    item.productionYear ? String(item.productionYear) : null,
    formatRuntime(item.runTimeTicks ?? null),
    item.officialRating ?? null,
  ].filter(Boolean);
  const director = item.people?.find(
    (person) => (person.Type ?? person.type) === 'Director',
  );
  const cast = (
    item.people
      ?.filter((person) => (person.Type ?? person.type) === 'Actor')
      .slice(0, 4)
      .map((person) => person.Name ?? person.name)
      .filter(Boolean) ?? []
  ).join(', ');
  const source = item.mediaSources?.[0];
  const videoStream = source?.MediaStreams?.find(
    (stream) => stream.Type === 'Video',
  );
  const audioStream = source?.MediaStreams?.find(
    (stream) => stream.Type === 'Audio',
  );
  const resolution = getResolutionLabel(videoStream?.Height ?? null);
  const videoCodec = videoStream?.Codec?.toUpperCase() ?? null;
  const audioLabel = audioStream
    ? `${audioStream.Codec?.toUpperCase()} ${
        audioStream.Channels ? `${audioStream.Channels}ch` : ''
      }`.trim()
    : null;
  const container = source?.Container?.toUpperCase() ?? null;
  const bitrate = formatBitrate(source?.Bitrate ?? null);
  const fileSize = formatFileSize(source?.Size ?? null);
  // An item the server resolves at playback time has no file behind it yet,
  // so anything file-shaped would be a guess. Everything else about it —
  // artwork, synopsis, cast, genres — is real and still shown.
  const fileCells = (
    item.locationType === 'Remote'
      ? []
      : [
          {label: t('media.quality'), value: resolution},
          {label: t('media.videoCodec'), value: videoCodec},
          {label: t('media.audio'), value: audioLabel},
          {label: t('media.container'), value: container},
          {label: t('media.bitrate'), value: bitrate},
          {label: t('media.fileSize'), value: fileSize},
        ]
  ).filter((cell) => cell.value);
  const isMovie = item.type === 'Movie';
  const isSeries = item.type === 'Series';

  return (
    <View style={styles.container}>
      <Image source={{uri: imageUrl}} style={styles.image} />
      <Text numberOfLines={2} style={styles.title}>
        {item.name}
      </Text>
      {metadata.length ? (
        <Text style={styles.metadata}>{metadata.join(' · ')}</Text>
      ) : null}
      {item.genres?.length ? (
        <View style={styles.genreRow}>
          {item.genres.slice(0, 4).map((genre) => (
            <View key={genre} style={styles.genreChip}>
              <Text style={styles.genreText}>{genre}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {item.communityRating !== null && item.communityRating !== undefined ? (
        <View style={styles.ratingRow}>
          <Text style={styles.star}>★</Text>
          <Text style={styles.ratingText}>
            {item.communityRating.toFixed(1)}/10
          </Text>
        </View>
      ) : null}
      {item.overview ? (
        <Text ellipsizeMode="tail" numberOfLines={6} style={styles.overview}>
          {item.overview}
        </Text>
      ) : null}
      {isMovie && director ? (
        <Text style={styles.personRow}>
          <Text style={styles.personLabel}>{t('media.director')} </Text>
          <Text style={styles.personName}>
            {director.Name ?? director.name}
          </Text>
        </Text>
      ) : null}
      {cast ? (
        <Text style={styles.castRow}>
          <Text style={styles.personLabel}>{t('media.cast')} </Text>
          <Text style={styles.personName}>{cast}</Text>
        </Text>
      ) : null}
      {isSeries && item.childCount !== null && item.childCount !== undefined ? (
        <Text style={styles.seriesSummary}>
          {tn('media.seasonCount', item.childCount)} ·{' '}
          {tn('media.episodeCount', item.recursiveItemCount ?? 0)}
        </Text>
      ) : null}
      {isMovie && source && fileCells.length ? (
        <>
          <View style={styles.divider} />
          <View style={styles.fileGrid}>
            {fileCells.map((cell) => (
              <View key={cell.label} style={styles.fileCell}>
                <Text style={styles.fileLabel}>{cell.label}</Text>
                <Text style={styles.fileValue}>{cell.value}</Text>
              </View>
            ))}
          </View>
        </>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  empty: {
    flex: 1,
  },
  container: {
    flex: 1,
    paddingLeft: 12,
    paddingRight: 4,
    paddingTop: 8,
  },
  image: {
    width: '100%',
    height: 90,
    borderRadius: 4,
    resizeMode: 'cover',
  },
  title: {
    color: colors.text.primary,
    fontSize: 11,
    fontWeight: 'bold',
    marginTop: 7,
  },
  metadata: {
    color: colors.text.secondary,
    fontSize: 6.5,
    marginTop: 3,
  },
  genreRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 4,
  },
  genreChip: {
    backgroundColor: colors.fill.hairline,
    borderRadius: 6,
    marginBottom: 2,
    marginRight: 3,
    paddingHorizontal: 4,
    paddingVertical: 1.5,
  },
  genreText: {
    color: colors.text.secondary,
    fontSize: 5.5,
  },
  ratingRow: {
    alignItems: 'center',
    flexDirection: 'row',
    marginTop: 4,
  },
  star: {
    color: colors.text.star,
    fontSize: 7,
    marginRight: 2.5,
  },
  ratingText: {
    color: colors.text.secondary,
    fontSize: 6.5,
  },
  overview: {
    color: colors.text.body,
    fontSize: 7.5,
    lineHeight: 11,
    marginTop: 5,
  },
  personRow: {
    fontSize: 7,
    marginTop: 5,
  },
  castRow: {
    fontSize: 7,
    marginTop: 3,
  },
  personLabel: {
    color: colors.text.secondary,
  },
  personName: {
    color: colors.text.primary,
  },
  seriesSummary: {
    color: colors.text.secondary,
    fontSize: 7.5,
    marginTop: 5,
  },
  divider: {
    backgroundColor: colors.fill.hairline,
    height: 0.5,
    marginBottom: 5,
    marginTop: 7,
  },
  fileGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  fileCell: {
    marginBottom: 3,
    width: '50%',
  },
  fileLabel: {
    color: colors.text.muted,
    fontSize: 6.5,
  },
  fileValue: {
    color: colors.text.primary,
    fontSize: 7,
  },
});
