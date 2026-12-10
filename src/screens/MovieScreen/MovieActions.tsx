import React, {useState} from 'react';
import {StyleSheet, View} from 'react-native';
import {t} from '../../i18n';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import {ResumePill} from '../../components/detail/ResumePill';
import {RoundButton} from '../../components/RoundButton';
import {isLiveItem} from '../../services/jellyfin/liveTv';

interface MovieActionsProps {
  item: JellyfinMediaItem;
  pillRef: React.Ref<View>;
  sourceRef?: React.Ref<any>;
  audioRef?: React.Ref<any>;
  subtitlesRef?: React.Ref<any>;
  /** The chosen source has more than one audio stream. */
  showAudio: boolean;
  /** The chosen source has at least one subtitle stream. */
  showSubtitles: boolean;
  onPlay(): void;
  onPlayFromStart(): void;
  onToggleWatched(): void;
  onToggleFavorite(): void;
  onTrailer(url: string): void;
  onSource(): void;
  onAudio(): void;
  onSubtitles(): void;
  /** Something in the row took focus. */
  onFocusArea?(): void;
}

type ButtonId =
  | 'restart'
  | 'watched'
  | 'favorite'
  | 'trailer'
  | 'source'
  | 'audio'
  | 'subtitles';

/** The Resume pill, then the round buttons beside the movie's other actions. */
export const MovieActions = ({
  item,
  pillRef,
  sourceRef,
  audioRef,
  subtitlesRef,
  showAudio,
  showSubtitles,
  onPlay,
  onPlayFromStart,
  onToggleWatched,
  onToggleFavorite,
  onTrailer,
  onSource,
  onAudio,
  onSubtitles,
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
        <RoundButton
          icon="☰"
          label={t('detail.source')}
          onPress={onSource}
          ref={sourceRef}
          testID="movie-source-button"
          {...track('source')}
        />
        {showAudio ? (
          <RoundButton
            icon="♪"
            label={t('detail.audio')}
            onPress={onAudio}
            ref={audioRef}
            testID="movie-audio-button"
            {...track('audio')}
          />
        ) : null}
        {showSubtitles ? (
          <RoundButton
            icon="CC"
            label={t('detail.subtitles')}
            onPress={onSubtitles}
            ref={subtitlesRef}
            testID="movie-subtitles-button"
            {...track('subtitles')}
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
    gap: 12,
    paddingBottom: 16,
  },
  buttons: {flexDirection: 'row', gap: 8},
});
