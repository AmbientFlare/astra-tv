/**
 * Album detail.
 *
 * Layout follows what the Jellyfin client gets right — cover, metadata line,
 * a row of actions, then the track list — while dropping the actions that
 * don't belong on a TV. Server-management items (edit metadata, edit images,
 * identify, refresh, delete) are deliberately absent: they need a keyboard and
 * a mouse, and a 10-foot remote is the wrong instrument for them.
 *
 * "View album artist" is kept, because arriving at an album from a search or a
 * playlist and wanting the rest of that artist's work is a real path.
 */
import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {FocusableItem} from '../../components/FocusableItem';
import {TrackRow} from '../../components/TrackRow';
import {
  getAlbum,
  getAlbumTracks,
  MusicAlbum,
  MusicSession,
  MusicTrack,
} from '../../services/jellyfin/music';
import {audioPlayback} from '../../services/audioPlayer';
import {ServerProfile} from '../../services/storage';
import {formatTotalRuntime, metaLine} from '../../utils/duration';
import {t, tn} from '../../i18n';
import {colors} from '../../theme';

interface AlbumDetailScreenProps {
  albumId: string;
  onBack?: () => void;
  onViewArtist?: (artistId: string, artistName?: string) => void;
  serverProfile: ServerProfile;
}

export const AlbumDetailScreen = ({
  albumId,
  onBack,
  onViewArtist,
  serverProfile,
}: AlbumDetailScreenProps) => {
  const [album, setAlbum] = useState<MusicAlbum | null>(null);
  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [isLoading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [playingTrackId, setPlayingTrackId] = useState<string | null>(null);

  const session: MusicSession = useMemo(
    () => ({
      accessToken: serverProfile.accessToken,
      serverUrl: serverProfile.serverUrl,
      userId: serverProfile.userId,
    }),
    [serverProfile],
  );

  useEffect(() => {
    let active = true;

    const load = async () => {
      setLoading(true);
      setErrorText(null);

      try {
        const [detail, trackPage] = await Promise.all([
          getAlbum(session, albumId),
          getAlbumTracks(session, albumId),
        ]);

        if (!active) {
          return;
        }

        setAlbum(detail);
        setTracks(trackPage.items);
      } catch (error) {
        if (active) {
          setErrorText(
            error instanceof Error ? error.message : t('music.loadAlbumFailed'),
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    load();

    return () => {
      active = false;
    };
  }, [albumId, session]);

  // Keep the now-playing highlight in sync while the user stays on the screen.
  useEffect(() => {
    audioPlayback.setSession(session);

    return audioPlayback.subscribe((status) => {
      setPlayingTrackId(status.track?.id ?? null);
    });
  }, [session]);

  const playFrom = useCallback(
    (startIndex: number, shuffle = false) => {
      audioPlayback.setSession(session);
      audioPlayback.play(tracks, {shuffle, startIndex});
    },
    [session, tracks],
  );

  if (isLoading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator />
      </View>
    );
  }

  if (errorText || !album) {
    return (
      <View style={styles.centered}>
        <Text style={styles.error}>
          {errorText ?? t('music.albumNotFound')}
        </Text>
        <FocusableItem
          hasTVPreferredFocus={true}
          onPress={onBack}
          style={styles.action}
          testID="album-back">
          <Text style={styles.actionText}>{t('common.back')}</Text>
        </FocusableItem>
      </View>
    );
  }

  const trackCount = tracks.length || album.trackCount;
  const totalTicks =
    album.runTimeTicks ??
    tracks.reduce((sum, track) => sum + (track.runTimeTicks ?? 0), 0);

  return (
    <View style={styles.root}>
      <ScrollView>
        <View style={styles.hero}>
          {album.imageUrl ? (
            <Image source={{uri: album.imageUrl}} style={styles.cover} />
          ) : (
            <View style={[styles.cover, styles.placeholder]}>
              <Text style={styles.placeholderText}>
                {album.name.slice(0, 1).toUpperCase()}
              </Text>
            </View>
          )}
          <View style={styles.heroText}>
            <Text numberOfLines={2} style={styles.title}>
              {album.name}
            </Text>
            {album.albumArtist ? (
              <Text style={styles.artist}>{album.albumArtist}</Text>
            ) : null}
            <Text style={styles.meta}>
              {metaLine(
                trackCount ? tn('music.trackCount', trackCount) : undefined,
                formatTotalRuntime(totalTicks),
                album.productionYear,
              )}
            </Text>

            <TVFocusGuideView style={styles.actions} trapFocusRight>
              <FocusableItem
                hasTVPreferredFocus={true}
                onPress={() => playFrom(0)}
                style={styles.action}
                testID="album-play">
                <Text style={styles.actionText}>{t('player.play')}</Text>
              </FocusableItem>
              <FocusableItem
                onPress={() => playFrom(0, true)}
                style={styles.action}
                testID="album-shuffle">
                <Text style={styles.actionText}>{t('music.shuffle')}</Text>
              </FocusableItem>
              {album.albumArtistId ? (
                <FocusableItem
                  onPress={() =>
                    onViewArtist?.(album.albumArtistId!, album.albumArtist)
                  }
                  style={styles.action}
                  testID="album-view-artist">
                  <Text style={styles.actionText}>{t('music.viewArtist')}</Text>
                </FocusableItem>
              ) : null}
              <FocusableItem
                onPress={onBack}
                style={styles.action}
                testID="album-back">
                <Text style={styles.actionText}>{t('common.back')}</Text>
              </FocusableItem>
            </TVFocusGuideView>
          </View>
        </View>

        <View style={styles.trackList}>
          {tracks.map((track, index) => (
            <TrackRow
              isPlaying={track.id === playingTrackId}
              key={track.id}
              onPress={() => playFrom(index)}
              track={track}
            />
          ))}
          {!tracks.length ? (
            <Text style={styles.status}>{t('music.albumEmpty')}</Text>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {backgroundColor: colors.surface.screen, flex: 1},
  centered: {
    alignItems: 'center',
    backgroundColor: colors.surface.screen,
    flex: 1,
    justifyContent: 'center',
  },
  hero: {flexDirection: 'row', padding: 16},
  cover: {
    backgroundColor: colors.surface.card,
    borderRadius: 5,
    height: 130,
    width: 130,
  },
  placeholder: {alignItems: 'center', justifyContent: 'center'},
  placeholderText: {color: colors.text.accent, fontSize: 32, fontWeight: '700'},
  heroText: {flex: 1, paddingLeft: 14},
  title: {color: colors.text.primary, fontSize: 20, fontWeight: '700'},
  artist: {color: colors.text.secondary, fontSize: 12, marginTop: 3},
  meta: {color: colors.text.muted, fontSize: 8.5, marginTop: 5},
  actions: {flexDirection: 'row', flexWrap: 'wrap', marginTop: 11},
  action: {
    borderRadius: 4,
    marginBottom: 5,
    marginRight: 6,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  actionText: {color: colors.text.primary, fontSize: 9.5, fontWeight: '600'},
  trackList: {paddingBottom: 20, paddingHorizontal: 13},
  status: {color: colors.text.muted, fontSize: 8.5, padding: 7},
  error: {color: colors.text.error, fontSize: 9.5, marginBottom: 8},
});
