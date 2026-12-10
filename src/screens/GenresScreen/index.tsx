import React, {useCallback, useRef, useState} from 'react';
import {
  ActivityIndicator,
  LayoutChangeEvent,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {FocusableItem} from '../../components/FocusableItem';
import {FocusedBackdrop} from '../../components/FocusedBackdrop';
import {useKeepInView} from '../../components/detail/useKeepInView';
import {t} from '../../i18n';
import {useShellBackdrop} from '../../navigation/AppShell';
import type {JellyfinLibrary} from '../../services/jellyfin';
import type {MergedGenre} from '../../services/jellyfin/libraryScope';
import type {ServerProfile} from '../../services/storage';
import {colors} from '../../theme';
import type {GenreTileModel} from './genreData';
import {GENRE_TILE, GenreTile} from './GenreTile';
import {useGenres} from './useGenres';

/** Tiles in a row. */
export const GENRE_COLUMNS = 5;
/** Between tiles and rows. */
const GAP = 12;
/** Room around the tiles for the focus ring. */
const PAD = 10;

const NO_IDS: string[] = [];
const NO_LIBRARIES: JellyfinLibrary[] = [];

export interface GenresScreenProps {
  serverProfile: ServerProfile;
  libraries?: JellyfinLibrary[];
  /** Hidden libraries add no genres, counts or pictures. */
  hiddenLibraryIds?: string[];
  onSelectGenre(genre: MergedGenre): void;
}

const rowsOf = (tiles: GenreTileModel[]) =>
  Array.from({length: Math.ceil(tiles.length / GENRE_COLUMNS)}, (_, row) =>
    tiles.slice(row * GENRE_COLUMNS, (row + 1) * GENRE_COLUMNS),
  );

/**
 * One tile per genre in the viewer's visible movie and show libraries.
 * Selecting one opens that genre's grid; Back comes to the same tile.
 */
export const GenresScreen = ({
  serverProfile,
  libraries = NO_LIBRARIES,
  hiddenLibraryIds = NO_IDS,
  onSelectGenre,
}: GenresScreenProps) => {
  const {tiles, isLoading, failed, initialFocusName, noteFocus, retry} =
    useGenres({serverProfile, libraries, hiddenLibraryIds});
  const [focusedName, setFocusedName] = useState(initialFocusName);
  const {scrollRef, scrollProps, layout, reveal} = useKeepInView();

  const initialIndex = Math.max(
    0,
    tiles?.findIndex((tile) => tile.name === initialFocusName) ?? 0,
  );
  const focusedTile =
    tiles?.find((tile) => tile.name === focusedName) ?? tiles?.[initialIndex];

  // Beside the rail the shell draws the picture across the whole screen.
  const shellBackdrop = useShellBackdrop(focusedTile?.pictureUrl);

  // The scroll view does not follow focus on the device: the row with focus
  // and its neighbours are kept on screen, since focus moves only to a tile
  // it can see. Coming back to a lower row scrolls to it once both the row
  // and the view have been measured.
  const restoreRow = Math.floor(initialIndex / GENRE_COLUMNS);
  const restore = useRef({rowReady: false, viewReady: false, done: false});
  const tryRestore = () => {
    const pending = restore.current;
    if (!pending.done && pending.rowReady && pending.viewReady) {
      pending.done = true;
      if (restoreRow > 0) {
        reveal(`row-${restoreRow}`);
      }
    }
  };

  const rowCount = tiles ? Math.ceil(tiles.length / GENRE_COLUMNS) : 0;
  const onFocusTile = useCallback(
    (tile: GenreTileModel, index: number) => {
      const row = Math.floor(index / GENRE_COLUMNS);
      setFocusedName(tile.name);
      noteFocus(tile.name);
      if (row + 1 < rowCount) {
        reveal(`row-${row + 1}`);
      }
      if (row > 0) {
        reveal(`row-${row - 1}`);
      }
      reveal(`row-${row}`);
    },
    [noteFocus, reveal, rowCount],
  );

  return (
    <View
      style={[styles.screen, !shellBackdrop && styles.opaque]}
      testID="genres-screen">
      {shellBackdrop ? null : (
        <View style={StyleSheet.absoluteFill} testID="genres-backdrop">
          <FocusedBackdrop
            imageUrl={focusedTile?.pictureUrl}
            blurRadius={12}
            darken
          />
        </View>
      )}
      {isLoading ? (
        <View style={styles.status} testID="genres-loading">
          <ActivityIndicator color={colors.text.accent} size="large" />
          <Text style={styles.statusText}>{t('library.genresLoading')}</Text>
        </View>
      ) : failed ? (
        <View style={styles.status} testID="genres-error">
          <Text style={styles.statusText}>{t('library.genresFailed')}</Text>
          <FocusableItem
            hasTVPreferredFocus
            onPress={retry}
            style={styles.button}
            testID="genres-retry">
            <Text style={styles.statusText}>{t('common.retry')}</Text>
          </FocusableItem>
        </View>
      ) : tiles && tiles.length === 0 ? (
        <View style={styles.status} testID="genres-empty">
          <Text style={styles.statusText}>{t('genres.empty')}</Text>
        </View>
      ) : (
        <ScrollView
          ref={scrollRef}
          {...scrollProps}
          onLayout={(event: LayoutChangeEvent) => {
            scrollProps.onLayout(event);
            restore.current.viewReady = true;
            tryRestore();
          }}
          contentContainerStyle={styles.grid}
          testID="genres-grid">
          {rowsOf(tiles ?? []).map((row, rowIndex) => (
            <View
              key={`row-${rowIndex}`}
              onLayout={(event) => {
                layout(`row-${rowIndex}`)(event);
                if (rowIndex === restoreRow) {
                  restore.current.rowReady = true;
                  tryRestore();
                }
              }}
              style={styles.row}>
              {row.map((tile, column) => {
                const index = rowIndex * GENRE_COLUMNS + column;
                return (
                  <GenreTile
                    key={tile.name}
                    genre={tile}
                    preferredFocus={index === initialIndex}
                    onFocus={() => onFocusTile(tile, index)}
                    onPress={() => onSelectGenre(tile)}
                  />
                );
              })}
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  screen: {flex: 1, paddingTop: 16},
  opaque: {backgroundColor: colors.surface.screen},
  grid: {padding: PAD, paddingBottom: 40, gap: GAP},
  row: {
    flexDirection: 'row',
    gap: GAP,
    height: GENRE_TILE.height,
  },
  status: {alignItems: 'center', gap: 10, paddingTop: 32},
  statusText: {color: colors.text.secondary, fontSize: 13},
  button: {
    backgroundColor: colors.surface.control,
    borderRadius: 14,
    justifyContent: 'center',
    minHeight: 28,
    paddingHorizontal: 14,
  },
});
