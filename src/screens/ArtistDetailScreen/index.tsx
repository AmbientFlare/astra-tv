/**
 * Artist detail, shaped like Spotify rather than like a folder listing:
 * hero, popular tracks, then the discography.
 *
 * Two decisions worth knowing about:
 *
 * 1. EXPAND ALL. Jellyfin's client makes you open each album to reach its
 *    tracks, which is painful when browsing a large discography. "Expand all albums"
 *    inlines every track in release order so a whole discography can be
 *    played without leaving the screen.
 *
 * 2. TOP TRACKS ARE BEST-EFFORT. Jellyfin has no global popularity, only this
 *    user's own play counts — zero across a freshly added library. The API
 *    layer falls back played -> rated -> newest album, so the section shows
 *    something meaningful on first run. It is labelled "Popular" only when it
 *    is genuinely play-count based.
 */
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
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
import {useRemoteInput} from '../../hooks/useRemoteInput';
import {
  getAlbumTracks,
  getArtist,
  getArtistAlbums,
  getArtistFallbackImage,
  getArtistTopTracks,
  MusicAlbum,
  MusicSession,
  MusicTrack,
} from '../../services/jellyfin/music';
import {sizedImageUrl} from '../../services/jellyfin/imageSize';
import {audioPlayback} from '../../services/audioPlayer';
import {ServerProfile} from '../../services/storage';
import {formatTotalRuntime, metaLine} from '../../utils/duration';
import {t, tn} from '../../i18n';
import {colors} from '../../theme';

interface ArtistDetailScreenProps {
  artistId: string;
  onBack?: () => void;
  onSelectAlbum?: (albumId: string) => void;
  serverProfile: ServerProfile;
}

interface AlbumWithTracks {
  album: MusicAlbum;
  tracks: MusicTrack[];
}

/** Album art, in dp: the row of covers and the small one by each album's tracks. */
const ALBUM_COVER = 100;
const HEADING_ART = 38;

export const ArtistDetailScreen = ({
  artistId,
  onBack,
  onSelectAlbum,
  serverProfile,
}: ArtistDetailScreenProps) => {
  const [artist, setArtist] = useState<{
    imageUrl?: string;
    name: string;
    overview?: string | null;
  } | null>(null);
  const [albums, setAlbums] = useState<MusicAlbum[]>([]);
  const [topTracks, setTopTracks] = useState<MusicTrack[]>([]);
  const [hasPlayCounts, setHasPlayCounts] = useState(false);
  const [expanded, setExpanded] = useState<AlbumWithTracks[] | null>(null);
  const [isExpanding, setExpanding] = useState(false);
  const [isLoading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [playingTrackId, setPlayingTrackId] = useState<string | null>(null);
  const scrollRef = useRef<ScrollView | null>(null);
  const jumpPresses = useRef({action: '', count: 0, time: 0});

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
      setExpanded(null);

      try {
        const [detail, albumPage, tracks] = await Promise.all([
          getArtist(session, artistId),
          getArtistAlbums(session, artistId, {limit: 200}),
          getArtistTopTracks(session, artistId, 10),
        ]);

        if (!active) {
          return;
        }

        setAlbums(albumPage.items);
        setTopTracks(tracks);
        setHasPlayCounts(tracks.some((track) => (track.playCount ?? 0) > 0));

        // Many artists have no image. Rather than a coloured box, borrow the
        // earliest album's cover — far better than an empty tile.
        let imageUrl = detail.imageUrl;

        if (!imageUrl) {
          imageUrl =
            (await getArtistFallbackImage(session, artistId)) ??
            albumPage.items[albumPage.items.length - 1]?.imageUrl;
        }

        if (active) {
          setArtist({
            imageUrl,
            name: detail.name,
            overview: detail.overview,
          });
        }
      } catch (error) {
        if (active) {
          setErrorText(
            error instanceof Error
              ? error.message
              : t('music.loadArtistFailed'),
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
  }, [artistId, session]);

  useEffect(() => {
    audioPlayback.setSession(session);

    return audioPlayback.subscribe((status) => {
      setPlayingTrackId(status.track?.id ?? null);
    });
  }, [session]);

  /** Every track by this artist, in release order — the expand-all payload. */
  const loadEverything = useCallback(async (): Promise<AlbumWithTracks[]> => {
    if (expanded) {
      return expanded;
    }

    // Newest first — the user wants recent work at the top when scanning a
    // discography for something to play.
    const ordered = [...albums].sort(
      (left, right) => (right.productionYear ?? 0) - (left.productionYear ?? 0),
    );
    const loaded = await Promise.all(
      ordered.map(async (album) => ({
        album,
        tracks: (await getAlbumTracks(session, album.id)).items,
      })),
    );

    setExpanded(loaded);

    return loaded;
  }, [albums, expanded, session]);

  const toggleExpand = useCallback(async () => {
    if (expanded) {
      setExpanded(null);
      return;
    }

    setExpanding(true);

    try {
      await loadEverything();
    } catch {
      setErrorText(t('music.loadAllAlbumsFailed'));
    } finally {
      setExpanding(false);
    }
  }, [expanded, loadEverything]);

  const playAll = useCallback(
    async (shuffle: boolean) => {
      const everything = await loadEverything();
      const tracks = everything.flatMap((entry) => entry.tracks);

      if (tracks.length) {
        audioPlayback.setSession(session);
        await audioPlayback.play(tracks, {shuffle});
      }
    },
    [loadEverything, session],
  );

  const playTracks = useCallback(
    (tracks: MusicTrack[], startIndex: number) => {
      audioPlayback.setSession(session);
      audioPlayback.play(tracks, {startIndex});
    },
    [session],
  );

  useRemoteInput(
    (action) => {
      if (!expanded || (action !== 'down' && action !== 'up')) {
        return;
      }

      const now = Date.now();
      const previous = jumpPresses.current;
      const count =
        previous.action === action && now - previous.time < 1200
          ? previous.count + 1
          : 1;

      jumpPresses.current = {action, count, time: now};

      if (count >= 3) {
        jumpPresses.current = {action: '', count: 0, time: now};
        if (action === 'down') {
          scrollRef.current?.scrollToEnd({animated: true});
        } else {
          scrollRef.current?.scrollTo({animated: true, y: 0});
        }
      }
    },
    {
      dedupeMs: 180,
    },
  );

  if (isLoading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator />
      </View>
    );
  }

  if (errorText && !artist) {
    return (
      <View style={styles.centered}>
        <Text style={styles.error}>{errorText}</Text>
        <FocusableItem
          hasTVPreferredFocus={true}
          onPress={onBack}
          style={styles.action}
          testID="artist-back">
          <Text style={styles.actionText}>{t('common.back')}</Text>
        </FocusableItem>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <ScrollView ref={scrollRef}>
        <View style={styles.hero}>
          {artist?.imageUrl ? (
            <Image source={{uri: artist.imageUrl}} style={styles.portrait} />
          ) : (
            <View style={[styles.portrait, styles.placeholder]}>
              <Text style={styles.placeholderText}>
                {(artist?.name ?? '?').slice(0, 1).toUpperCase()}
              </Text>
            </View>
          )}
          <View style={styles.heroText}>
            <Text numberOfLines={2} style={styles.title}>
              {artist?.name}
            </Text>
            <Text style={styles.meta}>
              {metaLine(
                albums.length
                  ? tn('music.albumsCount', albums.length)
                  : undefined,
                expanded
                  ? tn(
                      'music.trackCount',
                      expanded.reduce(
                        (sum, entry) => sum + entry.tracks.length,
                        0,
                      ),
                    )
                  : undefined,
              )}
            </Text>

            <TVFocusGuideView style={styles.actions} trapFocusRight>
              <FocusableItem
                hasTVPreferredFocus={true}
                onPress={() => playAll(false)}
                style={styles.action}
                testID="artist-play-all">
                <Text style={styles.actionText}>{t('music.playAll')}</Text>
              </FocusableItem>
              <FocusableItem
                onPress={() => playAll(true)}
                style={styles.action}
                testID="artist-shuffle">
                <Text style={styles.actionText}>{t('music.shuffle')}</Text>
              </FocusableItem>
              <FocusableItem
                onPress={toggleExpand}
                style={styles.action}
                testID="artist-expand">
                <Text style={styles.actionText}>
                  {isExpanding
                    ? 'Loading...'
                    : expanded
                    ? t('music.collapseAlbums')
                    : t('music.expandAlbums')}
                </Text>
              </FocusableItem>
              <FocusableItem
                onPress={onBack}
                style={styles.action}
                testID="artist-back">
                <Text style={styles.actionText}>{t('common.back')}</Text>
              </FocusableItem>
            </TVFocusGuideView>
          </View>
        </View>

        {errorText ? <Text style={styles.error}>{errorText}</Text> : null}

        {topTracks.length && !expanded ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>
              {hasPlayCounts ? t('music.popular') : t('music.tracks')}
            </Text>
            {topTracks.map((track, index) => (
              <TrackRow
                isPlaying={track.id === playingTrackId}
                key={track.id}
                onPress={() => playTracks(topTracks, index)}
                position={index + 1}
                track={track}
              />
            ))}
          </View>
        ) : null}

        {expanded ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>{t('music.allTracks')}</Text>
            {expanded.map((entry) => (
              <View key={entry.album.id}>
                <View style={styles.albumHeading}>
                  {entry.album.imageUrl ? (
                    <Image
                      source={{
                        uri: sizedImageUrl(entry.album.imageUrl, HEADING_ART),
                      }}
                      style={styles.albumHeadingArt}
                    />
                  ) : (
                    <View style={[styles.albumHeadingArt, styles.placeholder]}>
                      <Text style={styles.albumHeadingPlaceholder}>
                        {entry.album.name.slice(0, 1).toUpperCase()}
                      </Text>
                    </View>
                  )}
                  <View>
                    <Text style={styles.albumHeadingTitle}>
                      {entry.album.name}
                    </Text>
                    <Text style={styles.albumHeadingYear}>
                      {entry.album.productionYear}
                    </Text>
                  </View>
                </View>
                {entry.tracks.map((track, index) => (
                  <TrackRow
                    isPlaying={track.id === playingTrackId}
                    key={track.id}
                    onPress={() => playTracks(entry.tracks, index)}
                    track={track}
                  />
                ))}
              </View>
            ))}
          </View>
        ) : (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>{t('music.albums')}</Text>
            <ScrollView horizontal={true}>
              <TVFocusGuideView style={styles.albumRow} trapFocusRight>
                {albums.map((album) => (
                  <FocusableItem
                    focus="card"
                    key={album.id}
                    onPress={() => onSelectAlbum?.(album.id)}
                    style={styles.albumTile}
                    testID={`artist-album-${album.id}`}>
                    {album.imageUrl ? (
                      <Image
                        source={{
                          uri: sizedImageUrl(album.imageUrl, ALBUM_COVER),
                        }}
                        style={styles.albumCover}
                      />
                    ) : (
                      <View style={[styles.albumCover, styles.placeholder]}>
                        <Text style={styles.placeholderText}>
                          {album.name.slice(0, 1).toUpperCase()}
                        </Text>
                      </View>
                    )}
                    <Text numberOfLines={1} style={styles.albumName}>
                      {album.name}
                    </Text>
                    <Text style={styles.albumMeta}>
                      {metaLine(
                        album.productionYear,
                        formatTotalRuntime(album.runTimeTicks),
                      )}
                    </Text>
                  </FocusableItem>
                ))}
              </TVFocusGuideView>
            </ScrollView>
            {!albums.length ? (
              <Text style={styles.status}>{t('music.noArtistAlbums')}</Text>
            ) : null}
          </View>
        )}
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
  portrait: {
    backgroundColor: colors.surface.card,
    borderRadius: 70,
    height: 120,
    width: 120,
  },
  placeholder: {alignItems: 'center', justifyContent: 'center'},
  placeholderText: {color: colors.text.accent, fontSize: 30, fontWeight: '700'},
  heroText: {flex: 1, paddingLeft: 15},
  title: {color: colors.text.primary, fontSize: 23, fontWeight: '700'},
  meta: {color: colors.text.muted, fontSize: 8.5, marginTop: 5},
  actions: {flexDirection: 'row', flexWrap: 'wrap', marginTop: 12},
  action: {
    borderRadius: 4,
    marginBottom: 5,
    marginRight: 6,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  actionText: {color: colors.text.primary, fontSize: 9.5, fontWeight: '600'},
  section: {paddingBottom: 13, paddingHorizontal: 13},
  sectionTitle: {
    color: colors.text.primary,
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 5,
    marginTop: 4,
  },
  albumHeading: {
    alignItems: 'center',
    flexDirection: 'row',
    marginTop: 9,
    paddingHorizontal: 7,
    paddingVertical: 4,
  },
  albumHeadingArt: {
    backgroundColor: colors.surface.card,
    borderRadius: 3,
    height: HEADING_ART,
    marginRight: 7,
    width: HEADING_ART,
  },
  albumHeadingPlaceholder: {
    color: colors.text.accent,
    fontSize: 14,
    fontWeight: '700',
  },
  albumHeadingTitle: {
    color: colors.text.secondary,
    fontSize: 10.5,
    fontWeight: '700',
  },
  albumHeadingYear: {color: colors.text.faint, fontSize: 7.5, marginTop: 1.5},
  albumRow: {flexDirection: 'row'},
  albumTile: {marginRight: 8, width: ALBUM_COVER},
  albumCover: {
    backgroundColor: colors.surface.card,
    borderRadius: 4,
    height: ALBUM_COVER,
    width: ALBUM_COVER,
  },
  albumName: {color: colors.text.primary, fontSize: 8.5, marginTop: 4},
  albumMeta: {color: colors.text.muted, fontSize: 7},
  status: {color: colors.text.muted, fontSize: 8.5, padding: 7},
  error: {color: colors.text.error, fontSize: 9, paddingHorizontal: 13},
});
