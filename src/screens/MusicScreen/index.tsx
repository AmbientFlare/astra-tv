/**
 * Music browse.
 *
 * Section order is deliberate and differs from Jellyfin's own client, which
 * leads with album suggestions: people look for an artist first.
 *
 * Scrolling is infinite rather than paged — the reference library has 821
 * albums and 11,547 tracks, and a "next page" button at 100 items is the main
 * complaint about the existing client. Pages are fetched on approach and the
 * list is windowed, so only a screenful of artwork is ever resident. That, plus
 * requesting small thumbnails, is what keeps this fast; there is no filesystem
 * API on Vega to cache art locally, and 821 covers are never on screen at once.
 */
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {FocusableItem} from '../../components/FocusableItem';
import {
  DEFAULT_PAGE_SIZE,
  getAlbumArtists,
  getAlbums,
  getGenres,
  getPlaylists,
  MusicSession,
  Page,
} from '../../services/jellyfin/music';
import {sizedImageUrl} from '../../services/jellyfin/imageSize';
import {
  getMusicViewMode,
  MusicViewMode,
  setMusicViewMode,
} from '../../services/storage';
import {ServerProfile} from '../../services/storage';
import {markerLetterFor} from './jumpMarker';
import {MessageKey, t, tn} from '../../i18n';
import {colors} from '../../theme';

export type MusicTab = 'artists' | 'albums' | 'genres' | 'playlists';

/** User-specified order: artists first, playlists last. */
export const MUSIC_TABS: Array<{key: MusicTab; label: MessageKey}> = [
  {key: 'artists', label: 'music.artists'},
  {key: 'albums', label: 'music.albums'},
  {key: 'genres', label: 'music.genres'},
  {key: 'playlists', label: 'nav.playlists'},
];

/** '#' collects everything that does not sort under a letter. */
export const JUMP_LETTERS = ['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')];

interface BrowseItem {
  id: string;
  imageUrl?: string;
  subtitle?: string;
  title: string;
}

interface MusicScreenProps {
  initialTab?: MusicTab;
  onBack?: () => void;
  onSelect?: (tab: MusicTab, item: BrowseItem) => void;
  serverProfile: ServerProfile;
}

// Measured on a real panel: 6 across leaves roughly two tiles of dead space.
const POSTER_COLUMNS = 8;
const LIST_COLUMNS = 1;
/** A tile's art, in dp, as a poster and as a list row. */
const POSTER_ART = 70;
const LIST_ART = 32;

export const MusicScreen = ({
  initialTab = 'artists',
  onBack,
  onSelect,
  serverProfile,
}: MusicScreenProps) => {
  const [tab, setTab] = useState<MusicTab>(initialTab);
  const [viewMode, setViewMode] = useState<MusicViewMode>('poster');
  const [items, setItems] = useState<BrowseItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [isLoading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [letter, setLetter] = useState<string | null>(null);
  // Where the user currently is in the alphabet, derived from what is on
  // screen rather than from the filter.
  const [markerLetter, setMarkerLetter] = useState<string | null>(null);

  // Guards against overlapping page requests and against a late response from
  // a tab the user has already navigated away from.
  const requestToken = useRef(0);
  const loadingMore = useRef(false);
  const columnsRef = useRef(1);
  // FlatList requires this to be referentially stable across renders.
  const onViewableItemsChanged = useRef(
    ({viewableItems}: {viewableItems: Array<{item?: BrowseItem}>}) => {
      const titles = viewableItems
        .map((entry) => entry.item?.title)
        .filter((title): title is string => Boolean(title));

      setMarkerLetter(markerLetterFor(titles, columnsRef.current));
    },
  ).current;

  const session: MusicSession = useMemo(
    () => ({
      accessToken: serverProfile.accessToken,
      serverUrl: serverProfile.serverUrl,
      userId: serverProfile.userId,
    }),
    [serverProfile],
  );

  const fetchPage = useCallback(
    async (
      activeTab: MusicTab,
      startIndex: number,
      activeLetter: string | null,
    ) => {
      const options = {
        limit: DEFAULT_PAGE_SIZE,
        startIndex,
        // '#' maps to Jellyfin's "sorts before A" bucket.
        ...(activeLetter === '#'
          ? {nameLessThan: 'A'}
          : activeLetter
          ? {nameStartsWith: activeLetter}
          : {}),
      };

      switch (activeTab) {
        case 'albums': {
          const page = await getAlbums(session, options);
          return mapPage(page, (album) => ({
            id: album.id,
            imageUrl: album.imageUrl,
            subtitle: album.albumArtist,
            title: album.name,
          }));
        }
        case 'genres': {
          const page = await getGenres(session, options);
          return mapPage(page, (genre) => ({
            id: genre.id,
            imageUrl: genre.imageUrl,
            title: genre.name,
          }));
        }
        case 'playlists': {
          const page = await getPlaylists(session, options);
          return mapPage(page, (playlist) => ({
            id: playlist.id,
            imageUrl: playlist.imageUrl,
            subtitle: playlist.trackCount
              ? tn('music.trackCount', playlist.trackCount)
              : undefined,
            title: playlist.name,
          }));
        }
        default: {
          const page = await getAlbumArtists(session, options);
          return mapPage(page, (artist) => ({
            id: artist.id,
            imageUrl: artist.imageUrl,
            subtitle: artist.albumCount
              ? tn('music.albumsCount', artist.albumCount)
              : undefined,
            title: artist.name,
          }));
        }
      }
    },
    [session],
  );

  // Reload from the top whenever the tab or the A-Z filter changes.
  useEffect(() => {
    let active = true;
    const token = (requestToken.current += 1);

    const load = async () => {
      setLoading(true);
      setErrorText(null);
      setItems([]);

      try {
        const [page, savedMode] = await Promise.all([
          fetchPage(tab, 0, letter),
          getMusicViewMode(tab),
        ]);

        if (!active || token !== requestToken.current) {
          return;
        }

        setItems(page.items);
        setTotalCount(page.totalCount);
        setViewMode(savedMode);
      } catch (error) {
        if (active && token === requestToken.current) {
          setErrorText(
            error instanceof Error ? error.message : t('music.loadFailed'),
          );
        }
      } finally {
        if (active && token === requestToken.current) {
          setLoading(false);
        }
      }
    };

    load();

    return () => {
      active = false;
    };
  }, [fetchPage, letter, tab]);

  const loadMore = useCallback(async () => {
    if (loadingMore.current || items.length >= totalCount || isLoading) {
      return;
    }

    loadingMore.current = true;
    const token = requestToken.current;

    try {
      const page = await fetchPage(tab, items.length, letter);

      // Drop the result if the tab or filter changed while it was in flight.
      if (token !== requestToken.current) {
        return;
      }

      setItems((existing) => {
        const seen = new Set(existing.map((item) => item.id));
        return [
          ...existing,
          ...page.items.filter((item) => !seen.has(item.id)),
        ];
      });
      setTotalCount(page.totalCount);
    } catch {
      // A failed page is not fatal; the user can scroll again to retry.
    } finally {
      loadingMore.current = false;
    }
  }, [fetchPage, isLoading, items.length, letter, tab, totalCount]);

  const toggleViewMode = useCallback(async () => {
    const nextMode: MusicViewMode = viewMode === 'poster' ? 'list' : 'poster';

    setViewMode(nextMode);
    // Remembered per section, so albums can be posters while artists are a list.
    await setMusicViewMode(tab, nextMode);
  }, [tab, viewMode]);

  const columns = viewMode === 'poster' ? POSTER_COLUMNS : LIST_COLUMNS;
  columnsRef.current = columns;

  return (
    <View style={styles.root}>
      <TVFocusGuideView style={styles.header} trapFocusRight>
        <FocusableItem onPress={onBack} style={styles.pill} testID="music-back">
          <Text style={styles.pillText}>{t('common.back')}</Text>
        </FocusableItem>
        <TVFocusGuideView style={styles.tabs}>
          {MUSIC_TABS.map((entry) => (
            <FocusableItem
              hasTVPreferredFocus={entry.key === initialTab}
              key={entry.key}
              onPress={() => {
                setTab(entry.key);
                setLetter(null);
              }}
              style={[styles.tab, tab === entry.key && styles.tabActive]}
              testID={`music-tab-${entry.key}`}>
              <Text style={styles.tabText}>{t(entry.label)}</Text>
            </FocusableItem>
          ))}
        </TVFocusGuideView>
        <FocusableItem
          onPress={toggleViewMode}
          style={styles.pill}
          testID="music-view-mode">
          <Text style={styles.pillText}>
            {viewMode === 'poster' ? t('settings.poster') : t('music.list')}
          </Text>
        </FocusableItem>
      </TVFocusGuideView>

      <Text style={styles.count}>
        {totalCount ? tn(`music.${tab}Count`, totalCount) : ''}
        {letter ? `  ·  ${letter}` : ''}
      </Text>

      <View style={styles.body}>
        <FlatList
          contentContainerStyle={styles.listContent}
          data={items}
          extraData={viewMode}
          initialNumToRender={columns * 3}
          key={`${tab}-${viewMode}`}
          keyExtractor={(item) => item.id}
          maxToRenderPerBatch={columns * 2}
          numColumns={columns}
          onEndReached={loadMore}
          onEndReachedThreshold={0.6}
          onViewableItemsChanged={onViewableItemsChanged}
          renderItem={({item}) => (
            <BrowseTile
              item={item}
              mode={viewMode}
              onPress={() => onSelect?.(tab, item)}
            />
          )}
          windowSize={7}
        />

        <TVFocusGuideView style={styles.jumpRail} trapFocusRight>
          {JUMP_LETTERS.map((entry) => (
            <FocusableItem
              key={entry}
              onPress={() => setLetter(letter === entry ? null : entry)}
              style={styles.jumpItem}
              testID={`music-jump-${entry}`}>
              <Text
                style={[
                  styles.jumpText,
                  markerLetter === entry && styles.jumpTextHere,
                  letter === entry && styles.jumpTextActive,
                ]}>
                {markerLetter === entry && letter !== entry
                  ? `\u25CF ${entry}`
                  : entry}
              </Text>
            </FocusableItem>
          ))}
        </TVFocusGuideView>
      </View>

      {isLoading ? <ActivityIndicator style={styles.spinner} /> : null}
      {errorText ? <Text style={styles.error}>{errorText}</Text> : null}
      {!isLoading && !errorText && !items.length ? (
        <Text style={styles.status}>{t('music.nothingHere')}</Text>
      ) : null}
    </View>
  );
};

const mapPage = <Source, Target>(
  page: Page<Source>,
  map: (item: Source) => Target,
): Page<Target> => ({
  items: page.items.map(map),
  startIndex: page.startIndex,
  totalCount: page.totalCount,
});

const BrowseTile = ({
  item,
  mode,
  onPress,
}: {
  item: BrowseItem;
  mode: MusicViewMode;
  onPress: () => void;
}) => (
  <FocusableItem
    focus="card"
    onPress={onPress}
    style={mode === 'poster' ? styles.posterTile : styles.listTile}
    testID={`music-item-${item.id}`}>
    {item.imageUrl ? (
      <Image
        source={{
          uri: sizedImageUrl(
            item.imageUrl,
            mode === 'poster' ? POSTER_ART : LIST_ART,
          ),
        }}
        style={mode === 'poster' ? styles.posterImage : styles.listImage}
      />
    ) : (
      <View
        style={[
          mode === 'poster' ? styles.posterImage : styles.listImage,
          styles.placeholder,
        ]}>
        <Text style={styles.placeholderText}>
          {item.title.slice(0, 1).toUpperCase()}
        </Text>
      </View>
    )}
    <View style={styles.tileText}>
      <Text numberOfLines={1} style={styles.tileTitle}>
        {item.title}
      </Text>
      {item.subtitle ? (
        <Text numberOfLines={1} style={styles.tileSubtitle}>
          {item.subtitle}
        </Text>
      ) : null}
    </View>
  </FocusableItem>
);

const styles = StyleSheet.create({
  root: {backgroundColor: colors.surface.screen, flex: 1, padding: 14},
  header: {alignItems: 'center', flexDirection: 'row', marginBottom: 5},
  tabs: {flex: 1, flexDirection: 'row', marginHorizontal: 8},
  tab: {
    borderRadius: 4,
    marginRight: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  tabActive: {backgroundColor: colors.surface.raised},
  tabText: {color: colors.text.primary, fontSize: 10, fontWeight: '600'},
  pill: {borderRadius: 4, paddingHorizontal: 9, paddingVertical: 4},
  pillText: {color: colors.text.secondary, fontSize: 9},
  count: {color: colors.text.faint, fontSize: 7.5, marginBottom: 5},
  body: {flexDirection: 'row', flex: 1},
  listContent: {paddingRight: 6},
  posterTile: {margin: 3, width: POSTER_ART},
  listTile: {alignItems: 'center', flexDirection: 'row', margin: 3},
  posterImage: {
    backgroundColor: colors.surface.card,
    borderRadius: 4,
    height: POSTER_ART,
    width: POSTER_ART,
  },
  listImage: {
    backgroundColor: colors.surface.card,
    borderRadius: 3,
    height: LIST_ART,
    width: LIST_ART,
  },
  placeholder: {alignItems: 'center', justifyContent: 'center'},
  placeholderText: {color: colors.text.accent, fontSize: 15, fontWeight: '700'},
  tileText: {marginLeft: 5, marginTop: 3},
  tileTitle: {color: colors.text.primary, fontSize: 8.5},
  tileSubtitle: {color: colors.text.muted, fontSize: 7},
  jumpRail: {paddingLeft: 4, width: 31},
  jumpItem: {alignItems: 'center', borderRadius: 2, paddingVertical: 0.5},
  jumpText: {color: colors.text.faint, fontSize: 7.5},
  jumpTextActive: {color: colors.text.accent, fontWeight: '700'},
  jumpTextHere: {color: colors.text.secondary, fontWeight: '600'},
  spinner: {marginTop: 6},
  status: {color: colors.text.muted, fontSize: 9, marginTop: 6},
  error: {color: colors.text.error, fontSize: 8.5, marginTop: 6},
});
