import React, {useState} from 'react';
import {StyleSheet, View} from 'react-native';
import {t} from '../../i18n';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import {ResumePill} from '../../components/detail/ResumePill';
import {hasVersions} from '../../components/versionPicker/versions';
import {RoundButton} from '../../components/RoundButton';
import {isLiveItem} from '../../services/jellyfin/liveTv';

interface MovieActionsProps {
  item: JellyfinMediaItem;
  pillRef: React.Ref<View>;
  versionRef?: React.Ref<any>;
  onPlay(): void;
  onPlayFromStart(): void;
  onToggleWatched(): void;
  onToggleFavorite(): void;
  onTrailer(url: string): void;
  onVersion(): void;
  /** Something in the row took focus. */
  onFocusArea?(): void;
}

type ButtonId = 'restart' | 'watched' | 'favorite' | 'trailer' | 'version';

/** The Resume pill, then the round buttons beside the movie's other actions. */
export const MovieActions = ({
  item,
  pillRef,
  versionRef,
  onPlay,
  onPlayFromStart,
  onToggleWatched,
  onToggleFavorite,
  onTrailer,
  onVersion,
  onFocusArea,
}: MovieActionsProps) => {
  const [focused, setFocused] = useState<ButtonId | null>(null);
  const trailer = item.remoteTrailers?.[0];
  const track = (id: ButtonId) => ({
    focused: focused === id,
    onFocus: () => {
      setFocused(id);
      onFocusArea?.();
    },
    onBlur: () => setFocused((now) => (now === id ? null : now)),
  });

  return (
    <View style={styles.block}>
      <ResumePill
        item={item}
        focusRef={pillRef}
        onFocus={onFocusArea}
        onPress={onPlay}
      />
      <View style={styles.buttons}>
        {(item.resumePositionTicks ?? 0) > 0 ? (
          <RoundButton
            icon="↺"
            label={t('poster.restart')}
            onPress={onPlayFromStart}
            testID="movie-restart-button"
            {...track('restart')}
          />
        ) : null}
        {/* A live stream never finishes, so it cannot be marked watched. */}
        {isLiveItem(item) ? null : (
          <RoundButton
            icon="✓"
            label={
              item.isPlayed
                ? t('poster.markUnwatched')
                : t('poster.markWatched')
            }
            onPress={onToggleWatched}
            testID="movie-watched-button"
            {...track('watched')}
          />
        )}
        <RoundButton
          icon={item.isFavorite ? '♥' : '♡'}
          label={
            item.isFavorite ? t('poster.unfavorite') : t('poster.favorite')
          }
          onPress={onToggleFavorite}
          testID="movie-favorite-button"
          {...track('favorite')}
        />
        {trailer ? (
          <RoundButton
            icon="▶"
            label={t('detail.trailer')}
            onPress={() => onTrailer(trailer.url)}
            testID="movie-trailer-button"
            {...track('trailer')}
          />
        ) : null}
        {hasVersions(item) ? (
          <RoundButton
            icon="☰"
            label={t('poster.version')}
            onPress={onVersion}
            ref={versionRef}
            testID="movie-version-button"
            {...track('version')}
          />
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  // One row, with room under it for the focused button's label.
  block: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 24,
    paddingBottom: 32,
  },
  buttons: {flexDirection: 'row', gap: 24},
});
