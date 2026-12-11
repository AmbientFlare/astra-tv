import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Linking, ScrollView, StyleSheet, View} from 'react-native';
import {useKeepInView} from '../../components/detail/useKeepInView';
import {
  TrackPickers,
  useTrackPickers,
} from '../../components/detail/TrackPickers';
import {useTrackChoices} from '../../components/detail/useTrackChoices';
import {CastRow, CastPerson} from '../../components/detail/CastRow';
import {DetailBackdrop} from '../../components/detail/DetailBackdrop';
import {
  SimilarRow,
  SIMILAR_CARD_SIZE,
} from '../../components/detail/SimilarRow';
import {LoadingOrError} from '../../components/LoadingOrError';
import {PosterMenuLayer} from '../../components/posterActions/PosterMenuLayer';
import {usePosterActions} from '../../components/posterActions/usePosterActions';
import {usePosterMenu} from '../../components/posterActions/usePosterMenu';
import {VersionPicker} from '../../components/versionPicker/VersionPicker';
import {versionOptions} from '../../components/versionPicker/versions';
import {useLatestCallbacks} from '../../hooks/useLatestCallbacks';
import {t} from '../../i18n';
import {setPlayed} from '../../services/jellyfin';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import {ServerProfile} from '../../services/storage';
import {colors} from '../../theme';
import {EpisodeRow, EpisodeTarget} from './EpisodeRow';
import {SeasonPills} from './SeasonPills';
import {castForEpisode} from './seriesModel';
import {SeriesActions} from './SeriesActions';
import {SeriesTop} from './SeriesTop';
import {useSeriesData} from './useSeriesData';
import {useStartEpisodeDetail} from './useStartEpisodeDetail';
import {
  useFocusSeason,
  useSeriesFocus,
  useStartEpisode,
} from './useSeriesFocus';
import {SeriesPlayOptions, useSeriesPlayback} from './useSeriesPlayback';

// Stands in for the start episode's streams until they have loaded.
const NO_EPISODE = {id: '', name: '', type: 'Episode'} as JellyfinMediaItem;

interface SeriesScreenProps {
  seriesId: string;
  initialSeasonId?: string;
  focusEpisodeId?: string;
  onBack?: () => void;
  onPlay?: (item: JellyfinMediaItem, options?: SeriesPlayOptions) => void;
  onSelectItem?: (item: JellyfinMediaItem) => void;
  onSelectPerson?: (personId: string, personName?: string) => void;
  serverProfile: ServerProfile;
}

export const SeriesScreen = ({
  seriesId,
  initialSeasonId,
  focusEpisodeId,
  onPlay,
  onSelectItem,
  onSelectPerson,
  serverProfile,
}: SeriesScreenProps) => {
  const data = useSeriesData({seriesId, initialSeasonId, serverProfile});
  const {series, seasons, seasonId, episodes, allEpisodes} = data;
  const [seriesPatch, setSeriesPatch] = useState<Partial<JellyfinMediaItem>>(
    {},
  );
  const [actionError, setActionError] = useState<string | null>(null);
  const pillRef = useRef<any>(null);
  const cards = useRef(new Map<string, any>());
  const episodeCards = useRef(new Map<string, EpisodeTarget>());

  // The page behind still holds focus when it opens, and
  // hasTVPreferredFocus alone does not take it.
  const focusPill = useCallback(() => {
    const timer = setTimeout(() => pillRef.current?.requestTVFocus?.(), 120);
    return () => clearTimeout(timer);
  }, []);
  useEffect(
    () => (focusEpisodeId ? undefined : focusPill()),
    [focusEpisodeId, focusPill],
  );

  const focus = useSeriesFocus(episodes, focusEpisodeId);
  const keep = useKeepInView();
  const leaveEpisodes = () => {
    focus.leaveEpisodes();
    keep.top();
  };
  useFocusSeason(
    focusEpisodeId,
    initialSeasonId,
    allEpisodes,
    data.selectSeason,
  );
  const startEpisode = useStartEpisode(
    data.nextUp,
    data.nextUpSettled,
    allEpisodes,
  );

  const showFailure = useCallback(
    () => setActionError(t('series.episodesError')),
    [],
  );
  const playback = useSeriesPlayback({
    onPlay,
    allEpisodes,
    restoreFocus: focusPill,
    onFailed: showFailure,
  });

  // Returns focus to the button that opened a picker.
  const focusButton = useCallback((target: React.RefObject<any>) => {
    const timer = setTimeout(() => target.current?.requestTVFocus?.(), 120);
    return () => clearTimeout(timer);
  }, []);
  const startDetail = useStartEpisodeDetail(startEpisode, serverProfile);
  const tracks = useTrackChoices(startDetail ?? NO_EPISODE);
  const pickers = useTrackPickers(
    startDetail ?? NO_EPISODE,
    tracks,
    focusButton,
  );

  const resume = () => {
    if (!startEpisode) {
      return;
    }
    const chosenTrack =
      tracks.audioIndex !== undefined || tracks.subtitleIndex !== undefined;
    // Track numbers belong to one source, so a chosen track names its
    // source rather than trusting the server to pick the same one.
    const mediaSourceId =
      tracks.pickedSourceId ?? (chosenTrack ? tracks.source?.Id : undefined);
    playback.playEpisode(startEpisode, {
      mediaSourceId,
      audioStreamIndex: tracks.audioIndex,
      subtitleStreamIndex: tracks.subtitleIndex,
    });
  };

  const {run} = usePosterActions(
    {
      serverUrl: serverProfile.serverUrl,
      accessToken: serverProfile.accessToken,
      userId: serverProfile.userId,
    },
    // A patch for another series starts over rather than adding to it.
    (patch) =>
      setSeriesPatch((current) =>
        current.id === patch.id ? {...current, ...patch} : patch,
      ),
  );

  const posterMenu = usePosterMenu({
    serverProfile,
    play: (item, options) => onPlay?.(item, options),
    openItem: (item) => onSelectItem?.(item),
    focusCard: (key, itemId) =>
      (key === 'similar' ? cards : episodeCards).current
        .get(itemId)
        ?.requestTVFocus?.(),
  });

  // Only this series' own changes lay over it.
  const shown = series
    ? {...series, ...(seriesPatch.id === series.id ? seriesPatch : {})}
    : null;
  const season = seasons.find((entry) => entry.id === seasonId);
  const seasonPlayed = !!season?.isPlayed;

  const markSeason = async () => {
    if (!season) {
      return;
    }
    const next = !seasonPlayed;
    setActionError(null);
    try {
      await setPlayed(
        serverProfile.serverUrl,
        serverProfile.accessToken,
        serverProfile.userId,
        season.id,
        next,
      );
      data.patchSeason(season.id, {
        isPlayed: next,
        unplayedItemCount: next ? 0 : episodes.length,
      });
      episodes.forEach((episode) =>
        data.patchEpisode(episode.id, {
          isPlayed: next,
          ...(next ? {resumePositionTicks: 0} : {}),
        }),
      );
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : t('detail.updateWatchedFailed'),
      );
    }
  };

  const favorite = () =>
    shown && run(shown.isFavorite ? 'unfavorite' : 'favorite', shown);

  // The actions keep their handlers while episodes take focus, so they do
  // not draw again on each move along the row.
  const actions = useLatestCallbacks({
    leaveEpisodes,
    resume,
    markSeason,
    favorite,
    trailer: (url: string) => Linking.openURL(url),
  });
  const {setOpen} = pickers;
  const hasTracks = !!startDetail;
  const trackButtons = useMemo(
    () =>
      hasTracks
        ? {
            showAudio: tracks.hasAudioChoice,
            showSubtitles: tracks.hasSubtitles,
            refs: pickers.refs,
            onSource: () => setOpen('source'),
            onAudio: () => setOpen('audio'),
            onSubtitles: () => setOpen('subtitles'),
          }
        : undefined,
    [
      hasTracks,
      tracks.hasAudioChoice,
      tracks.hasSubtitles,
      pickers.refs,
      setOpen,
    ],
  );

  const people = (
    focus.focused && shown
      ? castForEpisode(focus.focused, shown)
      : shown?.people ?? []
  ) as CastPerson[];
  const episodesShown = episodes.map(posterMenu.patch);

  if (!shown) {
    return (
      <View style={styles.screen} testID="series-screen">
        <DetailBackdrop />
        <View style={styles.content}>
          <LoadingOrError
            errorText={data.seriesError}
            isLoading={!data.seriesError}
            loadingText={t('detail.loadingDetails')}
            onRetry={data.retry}
            testID="detail-status"
          />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.screen} testID="series-screen">
      <DetailBackdrop backdropUrl={shown.backdropUrl} />
      <ScrollView
        ref={keep.scrollRef}
        contentContainerStyle={styles.content}
        testID="series-scroll"
        {...keep.scrollProps}>
        <SeriesTop
          series={shown}
          episode={focus.focused}
          seasonCount={seasons.length}
        />
        <LoadingOrError errorText={actionError} testID="series-status" />
        <SeriesActions
          nextUp={startEpisode}
          seasonNumber={season?.indexNumber ?? 0}
          seasonPlayed={seasonPlayed}
          isFavorite={!!shown.isFavorite}
          trailerUrl={shown.remoteTrailers?.[0]?.url}
          trackButtons={trackButtons}
          pillRef={pillRef}
          onFocusArea={actions.leaveEpisodes}
          onResume={actions.resume}
          onRandom={playback.playRandom}
          onShuffle={playback.playShuffled}
          onMarkSeason={actions.markSeason}
          onFavorite={actions.favorite}
          onTrailer={actions.trailer}
        />
        <SeasonPills
          seasons={seasons}
          selectedId={seasonId}
          onFocusPill={leaveEpisodes}
          onSelect={(entry) => data.selectSeason(entry.id)}
        />
        <View onLayout={keep.layout('episodes')} testID="series-episodes">
          <EpisodeRow
            episodes={episodesShown}
            cards={episodeCards}
            state={data.episodesState}
            initialFocusId={focus.initialFocusId}
            onFocusEpisode={(episode) => {
              focus.focusEpisode(episode);
              keep.reveal('episodes');
            }}
            onSelectEpisode={playback.playEpisode}
            onMenuEpisode={(episode, target) =>
              posterMenu.openMenu('episode', episode, target)
            }
            onRetry={data.retry}
          />
        </View>
        <CastRow
          people={people}
          onLayout={keep.layout('cast')}
          onFocusArea={() => keep.reveal('cast')}
          onSelectPerson={(person) => {
            const id = person.id ?? person.Id;
            if (id) {
              onSelectPerson?.(id, person.name ?? person.Name);
            }
          }}
        />
        <SimilarRow
          items={posterMenu.patchItems(data.similar)}
          cards={cards}
          onLayout={keep.layout('similar')}
          onFocusArea={() => keep.reveal('similar')}
          onSelectItem={(item) => onSelectItem?.(item)}
          onMenuItem={(item, target) =>
            posterMenu.openMenu('similar', item, target)
          }
        />
      </ScrollView>
      {playback.picking ? (
        <VersionPicker
          title={t('version.pickerTitle')}
          options={versionOptions(playback.picking)}
          onPick={playback.pickVersion}
          onClose={playback.closePicker}
        />
      ) : null}
      {startDetail ? (
        <TrackPickers detail={startDetail} tracks={tracks} pickers={pickers} />
      ) : null}
      <PosterMenuLayer
        accent={colors.fill.accent}
        // An episode card is drawn as it was measured.
        size={
          posterMenu.layer.menu?.key === 'similar'
            ? SIMILAR_CARD_SIZE
            : undefined
        }
        artFor={(item) =>
          item.type === 'Episode' ? item.imageUrl ?? item.thumbUrl : undefined
        }
        {...posterMenu.layer}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  screen: {flex: 1, backgroundColor: colors.surface.screen},
  content: {gap: 8, paddingBottom: 24, paddingHorizontal: 28, paddingTop: 20},
});
