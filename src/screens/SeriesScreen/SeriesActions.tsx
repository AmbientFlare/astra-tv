import React, {useRef, useState} from 'react';
import {StyleSheet, View} from 'react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {ConfirmDialog} from '../../components/ConfirmDialog';
import {ResumePill} from '../../components/detail/ResumePill';
import {
  TrackButtonId,
  TrackButtons,
} from '../../components/detail/TrackButtons';
import {RoundButton} from '../../components/RoundButton';
import {t} from '../../i18n';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';

/** Source, Audio and Subtitles for the episode the pill plays. */
export interface SeriesTrackButtons {
  showAudio: boolean;
  showSubtitles: boolean;
  refs: Record<TrackButtonId, React.Ref<any>>;
  onSource(): void;
  onAudio(): void;
  onSubtitles(): void;
}

interface SeriesActionsProps {
  /** What the pill plays: the episode to resume or start. */
  nextUp: JellyfinMediaItem | null;
  /** The open season's number, for the confirm question. */
  seasonNumber: number;
  seasonPlayed: boolean;
  isFavorite: boolean;
  trailerUrl?: string;
  /** Absent until the start episode's streams are known. */
  trackButtons?: SeriesTrackButtons;
  pillRef?: React.Ref<View>;
  /** Focus landed on the pill or any button. */
  onFocusArea?(): void;
  onResume(): void;
  onRandom(): void;
  onShuffle(): void;
  /** Called once the viewer has confirmed; the page flips the season. */
  onMarkSeason(): void;
  onFavorite(): void;
  onTrailer(url: string): void;
}

type ButtonId =
  | 'random'
  | 'shuffle'
  | 'season'
  | 'favorite'
  | 'trailer'
  | TrackButtonId;

/**
 * The Resume pill, then dice, shuffle, mark season, heart, trailer, tracks.
 * Memoised: the page draws again each time an episode takes focus.
 */
export const SeriesActions = React.memo(function SeriesActionsView({
  nextUp,
  seasonNumber,
  seasonPlayed,
  isFavorite,
  trailerUrl,
  trackButtons,
  pillRef,
  onFocusArea,
  onResume,
  onRandom,
  onShuffle,
  onMarkSeason,
  onFavorite,
  onTrailer,
}: SeriesActionsProps) {
  const [focused, setFocused] = useState<ButtonId | null>(null);
  const [confirming, setConfirming] = useState(false);
  const seasonButton = useRef<any>(null);
  const track = (id: ButtonId) => ({
    focused: focused === id,
    onFocus: () => {
      setFocused(id);
      onFocusArea?.();
    },
    onBlur: () => setFocused((now) => (now === id ? null : now)),
  });
  const labelArgs = {
    season: nextUp?.parentIndexNumber ?? '',
    episode: nextUp?.indexNumber ?? '',
  };
  const resuming = (nextUp?.resumePositionTicks ?? 0) > 0;

  const cancel = () => {
    setConfirming(false);
    // The dialog held focus; give it back to the button that opened it.
    requestAnimationFrame(() => seasonButton.current?.requestTVFocus?.());
  };

  return (
    <TVFocusGuideView style={styles.block} trapFocusLeft trapFocusRight>
      {nextUp ? (
        <ResumePill
          item={nextUp}
          focusRef={pillRef}
          onFocus={onFocusArea}
          label={t(
            resuming ? 'series.resumeLabel' : 'series.playLabel',
            labelArgs,
          )}
          onPress={onResume}
        />
      ) : (
        <View style={styles.pillSpace} testID="series-pill-space" />
      )}
      <View style={styles.buttons}>
        <RoundButton
          icon="⚄"
          label={t('series.random')}
          onPress={onRandom}
          testID="series-random-button"
          {...track('random')}
        />
        <RoundButton
          icon="⇄"
          label={t('series.shuffle')}
          onPress={onShuffle}
          testID="series-shuffle-button"
          {...track('shuffle')}
        />
        <RoundButton
          ref={seasonButton}
          icon="✓"
          label={
            seasonPlayed
              ? t('series.markSeasonUnwatched')
              : t('series.markSeasonWatched')
          }
          onPress={() => setConfirming(true)}
          testID="series-season-button"
          {...track('season')}
        />
        <RoundButton
          icon={isFavorite ? '♥' : '♡'}
          label={isFavorite ? t('poster.unfavorite') : t('poster.favorite')}
          onPress={onFavorite}
          testID="series-favorite-button"
          {...track('favorite')}
        />
        {trailerUrl ? (
          <RoundButton
            icon="▶"
            label={t('detail.trailer')}
            onPress={() => onTrailer(trailerUrl)}
            testID="series-trailer-button"
            {...track('trailer')}
          />
        ) : null}
        {trackButtons ? (
          <TrackButtons testIDPrefix="series" track={track} {...trackButtons} />
        ) : null}
      </View>
      {confirming ? (
        <ConfirmDialog
          title={t(
            seasonPlayed ? 'series.confirmUnwatched' : 'series.confirmWatched',
            {n: seasonNumber},
          )}
          onCancel={cancel}
          onConfirm={() => {
            setConfirming(false);
            onMarkSeason();
          }}
        />
      ) : null}
    </TVFocusGuideView>
  );
});

const styles = StyleSheet.create({
  // One row, with room under it for the focused button's label.
  block: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    paddingBottom: 8,
  },
  // The pill's height, held until there is a pill so nothing jumps.
  pillSpace: {height: 32},
  buttons: {flexDirection: 'row', gap: 8},
});
